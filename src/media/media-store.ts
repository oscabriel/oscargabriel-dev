import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as Layer from "effect/Layer";

import { Db } from "@/db/db";
import { MediaFiles } from "@/db/schema";
import type { MediaFile } from "@/domain/media";
import { UnsupportedImage } from "@/domain/media";
import { WorkerEnv } from "@/env";
import { sniffImageType } from "@/media/sniff";

// An image to store: its bytes, the name it was uploaded under (for error
// messages only) and its alt text.
export interface MediaUpload {
	readonly fileName: string;
	readonly bytes: Uint8Array<ArrayBuffer>;
	readonly alt: string;
}

export class MediaStore extends Context.Service<
	MediaStore,
	{
		readonly upload: (
			upload: MediaUpload
		) => Effect.Effect<MediaFile, UnsupportedImage>;
		readonly list: Effect.Effect<readonly MediaFile[]>;
	}
>()("app/MediaStore", {
	make: Effect.gen(function* () {
		const db = yield* Db;
		// Read when the layer is built, per request, not at module load.
		const bucket = (yield* WorkerEnv).MEDIA;

		// Keys are the SHA-256 of the bytes, so the same image uploaded twice
		// lands on the same object and row, and a key never changes content.
		const upload = Effect.fn("MediaStore.upload")(function* ({
			fileName,
			bytes,
			alt,
		}: MediaUpload) {
			const type = sniffImageType(bytes);

			if (type === undefined) {
				return yield* new UnsupportedImage({ fileName });
			}

			const digest = yield* Effect.promise(
				async () => await crypto.subtle.digest("SHA-256", bytes)
			);

			const key = `images/${Hex.encode(new Uint8Array(digest))}.${type.extension}`;
			// Object first, then row: a row never points at a missing object.
			yield* Effect.promise(
				async () =>
					await bucket.put(key, bytes, {
						httpMetadata: { contentType: type.contentType },
					})
			);

			const rows = yield* db
				.insert(MediaFiles)
				.values({
					key,
					contentType: type.contentType,
					size: bytes.byteLength,
					alt,
				})
				.onConflictDoUpdate({ target: MediaFiles.key, set: { alt } })
				.returning()
				.pipe(Effect.orDie);

			return yield* Effect.fromNullishOr(rows[0]).pipe(Effect.orDie);
		});

		// Newest first for the header-image picker. Ids only grow, so they
		// order exactly where the second-resolution `createdAt` can tie.
		const list = Effect.fn("MediaStore.list")(function* () {
			return yield* db.query.MediaFiles.findMany({
				orderBy: { id: "desc" },
			}).pipe(Effect.orDie);
		});

		return { upload, list: list() };
	}),
}) {
	static readonly layer = Layer.effect(this, this.make).pipe(
		Layer.provide(Db.layer)
	);
}
