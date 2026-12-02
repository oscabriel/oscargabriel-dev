import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import * as Multipart from "effect/http/Multipart";
// The admin JSON API under /api/admin: posts and the media library. Cloudflare
// Access gates the whole prefix at the edge (alchemy.run.ts), and every
// endpoint also runs the AdminAccess check on the Worker. Shared by the server,
// the admin pages and scripts/posts.ts, so it holds Schemas only.
import * as Schema from "effect/Schema";

import { AccessDenied } from "@/domain/access";
import type { CurrentAdmin } from "@/domain/access";
import {
	InvalidUpload,
	MediaFile,
	UnsupportedImage,
	UploadTooLarge,
} from "@/domain/media";
import {
	AdminPost,
	AdminPostSummary,
	PostChanged,
	PostDraft,
	PostIdNotFound,
	PostStatusChange,
	PostUpdate,
	RerenderReport,
	SlugTaken,
	UnsupportedMarkdown,
} from "@/domain/post";
import { MAX_BODY_BYTES } from "@/media/limits";

// Proves the request comes from the admin, or fails with AccessDenied (401).
// The server's implementation is in src/server/access.ts.
export class AdminAccess extends HttpApiMiddleware.Service<
	AdminAccess,
	{ provides: CurrentAdmin }
>()("app/AdminAccess", { error: AccessDenied }) {}

const PostId = { id: Schema.Int };

// The posts and media groups without AdminAccess, so the server can put its
// own per-request middleware inside the check (src/server/api.ts). Clients use
// AdminApi below.
export class AdminPostsGroup extends HttpApiGroup.make("posts").add(
	HttpApiEndpoint.get("list", "/posts", {
		success: Schema.Array(AdminPostSummary),
	}),
	HttpApiEndpoint.get("byId", "/posts/:id", {
		params: PostId,
		success: AdminPost,
		error: PostIdNotFound,
	}),
	HttpApiEndpoint.post("create", "/posts", {
		payload: PostDraft,
		success: AdminPost,
		error: [SlugTaken, UnsupportedMarkdown],
	}),
	HttpApiEndpoint.put("update", "/posts/:id", {
		params: PostId,
		payload: PostUpdate,
		success: AdminPost,
		error: [PostIdNotFound, PostChanged, SlugTaken, UnsupportedMarkdown],
	}),
	HttpApiEndpoint.post("publish", "/posts/:id/publish", {
		params: PostId,
		success: PostStatusChange,
		error: PostIdNotFound,
	}),
	HttpApiEndpoint.post("unpublish", "/posts/:id/unpublish", {
		params: PostId,
		success: PostStatusChange,
		error: PostIdNotFound,
	}),
	HttpApiEndpoint.delete("remove", "/posts/:id", {
		params: PostId,
		success: Schema.Struct({ id: Schema.Int }),
		error: PostIdNotFound,
	}),
	// Renders every stored body again (the backfill for the `doc` and `code`
	// columns). Safe to repeat.
	HttpApiEndpoint.post("rerender", "/posts/rerender", {
		success: RerenderReport,
	})
) {}

export class AdminMediaGroup extends HttpApiGroup.make("media").add(
	HttpApiEndpoint.get("list", "/media", {
		success: Schema.Array(MediaFile),
	}),
	// A multipart form with an image in `file` and its alt text in `alt`. Read
	// as a stream so a Worker never writes the parts to a file system, and
	// capped at MAX_BODY_BYTES.
	HttpApiEndpoint.post("upload", "/media", {
		payload: Schema.Struct({
			file: Multipart.SingleFileSchema,
			alt: Schema.NonEmptyString,
		}).pipe(
			HttpApiSchema.asMultipartStream({
				maxParts: 2,
				maxFileSize: MAX_BODY_BYTES,
				maxTotalSize: MAX_BODY_BYTES,
			})
		),
		success: MediaFile,
		error: [UnsupportedImage, UploadTooLarge, InvalidUpload],
	})
) {}

export class AdminApi extends HttpApi.make("admin")
	.add(AdminPostsGroup, AdminMediaGroup)
	.middleware(AdminAccess)
	.prefix("/api/admin") {}
