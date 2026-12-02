import * as Schema from "effect/Schema";

// An image in the media library, stored in R2 under `key` and served at
// `/media/<key>`.
export const MediaFile = Schema.Struct({
	id: Schema.Int,
	key: Schema.String,
	contentType: Schema.String,
	size: Schema.Int,
	alt: Schema.NullOr(Schema.String),
	createdAt: Schema.Date,
});

export type MediaFile = typeof MediaFile.Type;

// The bytes aren't a PNG, JPEG, GIF, WebP or AVIF image. The file's name and
// the client's MIME type are never trusted.
export class UnsupportedImage extends Schema.TaggedError<UnsupportedImage>()(
	"UnsupportedImage",
	{ fileName: Schema.String },
	{ httpApiStatus: 415 }
) {}

// The request body, an upload or any other, is over the admin API's body cap.
export class UploadTooLarge extends Schema.TaggedError<UploadTooLarge>()(
	"UploadTooLarge",
	{ maxBytes: Schema.Int },
	{ httpApiStatus: 413 }
) {}

// The multipart body is malformed or lacks its `file` or `alt` part.
export class InvalidUpload extends Schema.TaggedError<InvalidUpload>()(
	"InvalidUpload",
	{ message: Schema.String },
	{ httpApiStatus: 400 }
) {}
