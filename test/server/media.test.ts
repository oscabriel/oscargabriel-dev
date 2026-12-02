import { describe, expect, test } from "bun:test";

import * as Effect from "effect/Effect";

import {
	InvalidUpload,
	UnsupportedImage,
	UploadTooLarge,
} from "@/domain/media";
import { MAX_BODY_BYTES } from "@/media/limits";

import { expectInstance } from "../support/expect";
import { withHarness } from "../support/server";

// A PNG signature and a little padding: enough for the sniffer.
const PNG_BYTES = Uint8Array.of(
	0x89,
	0x50,
	0x4e,
	0x47,
	0x0d,
	0x0a,
	0x1a,
	0x0a,
	0,
	0,
	0,
	0
);

function form(parts: {
	readonly file?: {
		readonly bytes: Uint8Array<ArrayBuffer>;
		readonly name: string;
		readonly type: string;
	};
	readonly alt?: string;
}) {
	const data = new FormData();

	if (parts.file !== undefined) {
		data.append(
			"file",
			new File([parts.file.bytes], parts.file.name, { type: parts.file.type })
		);
	}

	if (parts.alt !== undefined) {
		data.append("alt", parts.alt);
	}

	return data;
}

const IMAGE_KEY = /^images\/[0-9a-f]{64}\.png$/u;

const png = { bytes: PNG_BYTES, name: "photo.png", type: "image/png" };

describe("media upload", () => {
	test("stores an image in R2 and the library, and serves it", async () => {
		const result = await withHarness(({ adminClient, fetch, env }) =>
			Effect.gen(function* () {
				const uploaded = yield* adminClient.media.upload({
					payload: form({ file: png, alt: "A photo" }),
				});

				const library = yield* adminClient.media.list();

				const served = yield* Effect.promise(
					async () => await fetch(`/media/${uploaded.key}`)
				);

				const bytes = new Uint8Array(
					yield* Effect.promise(async () => await served.arrayBuffer())
				);

				const revalidated = yield* Effect.promise(
					async () =>
						await fetch(`/media/${uploaded.key}`, {
							headers: { "if-none-match": served.headers.get("etag") ?? "" },
						})
				);

				return {
					uploaded,
					library,
					stored: env.media.objects.has(uploaded.key),
					served,
					bytes,
					revalidated,
				};
			})
		);

		expect(result.uploaded.key).toMatch(IMAGE_KEY);
		expect(result.uploaded).toMatchObject({
			contentType: "image/png",
			size: PNG_BYTES.byteLength,
			alt: "A photo",
		});
		expect(result.library).toEqual([result.uploaded]);
		expect(result.stored).toBe(true);
		expect(result.served.status).toBe(200);
		expect(result.bytes).toEqual(PNG_BYTES);
		expect(Object.fromEntries(result.served.headers)).toMatchObject({
			"content-type": "image/png",
			"cache-control": "public, max-age=86400",
			"x-content-type-options": "nosniff",
		});
		expect(result.served.headers.get("etag")).toBeString();
		expect(result.revalidated.status).toBe(304);
	});

	test("answers 415 UnsupportedImage for bytes that aren't an image, whatever the name says", async () => {
		const result = await withHarness(({ adminClient, env }) =>
			Effect.gen(function* () {
				const error = yield* adminClient.media
					.upload({
						payload: form({
							file: {
								bytes: new TextEncoder().encode("not an image"),
								name: "sneaky.png",
								type: "image/png",
							},
							alt: "Nothing",
						}),
					})
					.pipe(Effect.flip);

				return { error, objects: env.media.objects.size };
			})
		);

		expect(expectInstance(result.error, UnsupportedImage).fileName).toBe(
			"sneaky.png"
		);
		expect(result.objects).toBe(0);
	});

	test("answers 413 UploadTooLarge for a file over the cap", async () => {
		const result = await withHarness(({ adminClient, fetch }) =>
			Effect.gen(function* () {
				const big = new Uint8Array(MAX_BODY_BYTES + 1);
				big.set(PNG_BYTES);

				const payload = form({
					file: { bytes: big, name: "big.png", type: "image/png" },
					alt: "Big",
				});

				const error = yield* adminClient.media
					.upload({ payload })
					.pipe(Effect.flip);

				const response = yield* Effect.promise(
					async () =>
						await fetch("/api/admin/media", { method: "POST", body: payload })
				);

				return { error, status: response.status };
			})
		);

		expectInstance(result.error, UploadTooLarge);
		expect(result.status).toBe(413);
	});

	test("answers 400 InvalidUpload without alt text or a file", async () => {
		const result = await withHarness(({ adminClient }) =>
			Effect.gen(function* () {
				const noAlt = yield* adminClient.media
					.upload({ payload: form({ file: png, alt: "  " }) })
					.pipe(Effect.flip);

				const noFile = yield* adminClient.media
					.upload({ payload: form({ alt: "Alt" }) })
					.pipe(Effect.flip);

				return { noAlt, noFile };
			})
		);

		expectInstance(result.noAlt, InvalidUpload);
		expectInstance(result.noFile, InvalidUpload);
	});
});

describe("GET /media/*", () => {
	test("answers 404 for a missing key", async () => {
		const response = await withHarness(({ fetch }) =>
			Effect.promise(async () => await fetch("/media/images/missing.png"))
		);

		expect(response.status).toBe(404);
		expect(await response.text()).toBe("Not found");
	});

	test("takes the type from the library when R2 stored octet-stream", async () => {
		const contentType = await withHarness(({ fetch, env }) =>
			Effect.gen(function* () {
				yield* Effect.promise(
					async () =>
						await env.media.put("images/seeded.webp", PNG_BYTES, {
							httpMetadata: { contentType: "application/octet-stream" },
						})
				);
				env.db.sqlite.run(
					"INSERT INTO media (key, content_type, size, alt) VALUES ('images/seeded.webp', 'image/webp', 12, 'Seeded')"
				);

				const response = yield* Effect.promise(
					async () => await fetch("/media/images/seeded.webp")
				);

				return response.headers.get("content-type");
			})
		);

		expect(contentType).toBe("image/webp");
	});
});
