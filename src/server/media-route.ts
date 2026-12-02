// GET /media/<key>: serves a media library object from R2, as
// src/routes/media.$.ts did.
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import type * as Layer from "effect/Layer";

import { WorkerEnv } from "@/env";
import { perRequest } from "@/server/request-services";

// Keys aren't content-hashed, so browsers recheck daily using the ETag.
const CACHE_CONTROL = "public, max-age=86400";

const GENERIC_CONTENT_TYPE = "application/octet-stream";

const PREFIX = "/media/";

const NOT_MODIFIED = 304;

const serveMedia = Effect.fn("serveMedia")(function* (
	request: HttpServerRequest.HttpServerRequest
) {
	const env = yield* WorkerEnv;
	const url = new URL(request.url, "http://localhost");
	const key = decodeURIComponent(url.pathname.slice(PREFIX.length));
	const conditions = new Headers(request.headers);

	const object = yield* Effect.promise(
		async () => await env.MEDIA.get(key, { onlyIf: conditions })
	);

	if (object === null) {
		return HttpServerResponse.text("Not found", { status: 404 });
	}

	const headers = new Headers();
	object.writeHttpMetadata(headers);
	headers.set("etag", object.httpEtag);
	headers.set("cache-control", CACHE_CONTROL);
	headers.set("x-content-type-options", "nosniff");

	// R2 leaves out the body when the If-None-Match precondition matches.
	if (!("body" in object)) {
		return HttpServerResponse.fromWeb(
			new Response(null, { status: NOT_MODIFIED, headers })
		);
	}

	// Objects written over Cloudflare's HTTP API (the v1 seed did this) are
	// stored as octet-stream: @distilled.cloud's upload lets its body media type
	// override the Content-Type we send. The media row keeps the real type.
	const storedType = object.httpMetadata?.contentType;

	if (storedType === undefined || storedType === GENERIC_CONTENT_TYPE) {
		const contentType = yield* Effect.promise(
			async () =>
				await env.DB.prepare("SELECT content_type FROM media WHERE key = ?")
					.bind(key)
					.first<string>("content_type")
		);

		if (contentType !== null) {
			headers.set("content-type", contentType);
		}
	}

	return HttpServerResponse.fromWeb(new Response(object.body, { headers }));
});

// The route. It reads the Worker's bindings, so it needs WorkerEnv per request
// (MediaRouteEnv).
export const MediaRoute = HttpRouter.add("GET", "/media/*", serveMedia);

// Provides WorkerEnv to the media route, built per request from `layer`.
export function mediaRouteEnv<E>(layer: Layer.Layer<WorkerEnv, E>) {
	return HttpRouter.middleware<{ provides: WorkerEnv }>()((httpEffect) =>
		perRequest(layer)(httpEffect)
	).layer;
}
