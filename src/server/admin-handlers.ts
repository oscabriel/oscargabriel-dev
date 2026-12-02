import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as Multipart from "effect/http/Multipart";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { InvalidUpload, UploadTooLarge } from "@/domain/media";
import { MAX_BODY_BYTES } from "@/media/limits";
import type { MediaUpload } from "@/media/media-store";
import { MediaStore } from "@/media/media-store";
import { AdminPosts } from "@/posts/admin-posts";
import { ServerAdminApi } from "@/server/api";

const PostsHandlers = HttpApiBuilder.group(
	ServerAdminApi,
	"posts",
	(handlers) =>
		handlers
			.handle("list", () =>
				Effect.gen(function* () {
					return yield* (yield* AdminPosts).listAll;
				})
			)
			.handle("byId", ({ params }) =>
				Effect.gen(function* () {
					return yield* (yield* AdminPosts).byId(params.id);
				})
			)
			.handle("create", ({ payload }) =>
				Effect.gen(function* () {
					return yield* (yield* AdminPosts).create(payload);
				})
			)
			.handle("update", ({ params, payload }) =>
				Effect.gen(function* () {
					return yield* (yield* AdminPosts).update(params.id, payload);
				})
			)
			.handle("publish", ({ params }) =>
				Effect.gen(function* () {
					return yield* (yield* AdminPosts).publish(params.id);
				})
			)
			.handle("unpublish", ({ params }) =>
				Effect.gen(function* () {
					return yield* (yield* AdminPosts).unpublish(params.id);
				})
			)
			.handle("remove", ({ params }) =>
				Effect.gen(function* () {
					return yield* (yield* AdminPosts).remove(params.id);
				})
			)
			.handle("rerender", () =>
				Effect.gen(function* () {
					return yield* (yield* AdminPosts).rerenderAll;
				})
			)
);

// The multipart limits that mean "too big"; anything else is a bad form.
const TOO_LARGE = new Set([
	"FileTooLarge",
	"FieldTooLarge",
	"BodyTooLarge",
	"TooManyParts",
]);

// One part of the upload form, read: a file's name and bytes, or a field's
// text.
interface ReadPart {
	readonly key: string;
	readonly file: { readonly name: string; readonly bytes: Uint8Array } | null;
	readonly text: string | null;
}

// Every file part is read to the end, so the stream moves on.
function readPart(
	part: Multipart.Part
): Effect.Effect<ReadPart, Multipart.MultipartError> {
	if (Multipart.isFile(part)) {
		return part.contentEffect.pipe(
			Effect.map((bytes) => ({
				key: part.key,
				file: { name: part.name, bytes },
				text: null,
			}))
		);
	}

	return Effect.succeed({ key: part.key, file: null, text: part.value });
}

// Reads the upload form: the image's bytes from the `file` part, the alt text
// from the `alt` field. The form holds at most two parts (the endpoint's
// `maxParts`), each capped at MAX_BODY_BYTES.
const readUpload = Effect.fn("readUpload")(function* (
	parts: Stream.Stream<Multipart.Part, Multipart.MultipartError>
) {
	const form = yield* parts.pipe(
		Stream.mapEffect(readPart),
		Stream.runCollect,
		Effect.catchTag("MultipartError", (error) =>
			Effect.fail(
				TOO_LARGE.has(error.reason._tag)
					? new UploadTooLarge({ maxBytes: MAX_BODY_BYTES })
					: new InvalidUpload({ message: error.message })
			)
		)
	);

	const file = form.find((part) => part.key === "file")?.file ?? null;
	const alt = form.find((part) => part.key === "alt")?.text ?? null;

	if (file === null) {
		return yield* new InvalidUpload({ message: "The form has no `file` part" });
	}

	if (alt === null || alt.trim() === "") {
		return yield* new InvalidUpload({ message: "The image needs alt text" });
	}

	const upload: MediaUpload = {
		fileName: file.name,
		// A copy, so the bytes sit in a plain ArrayBuffer for R2 and SubtleCrypto.
		bytes: new Uint8Array(file.bytes),
		alt,
	};

	return upload;
});

const MediaHandlers = HttpApiBuilder.group(
	ServerAdminApi,
	"media",
	(handlers) =>
		handlers
			.handle("list", () =>
				Effect.gen(function* () {
					return yield* (yield* MediaStore).list;
				})
			)
			.handle("upload", ({ payload }) =>
				Effect.gen(function* () {
					const upload = yield* readUpload(payload);

					return yield* (yield* MediaStore).upload(upload);
				})
			)
);

// Every admin group's handlers. They need AdminAccess, AdminBodyLimit and
// AdminServices.
export const AdminHandlers = Layer.mergeAll(PostsHandlers, MediaHandlers);
