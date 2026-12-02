// The services API handlers read, built once per request. workerd pins I/O
// objects, such as D1's prepared statements, to the request that created
// them, so nothing built on a binding may outlive its request: each request
// builds these Layers in its own scope, with a memo map of its own, and the
// scope closes when the request ends.
import * as Effect from "effect/Effect";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import type * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";

import { WorkerEnv } from "@/env";
import { MediaStore } from "@/media/media-store";
import { AdminPosts } from "@/posts/admin-posts";
import { Posts } from "@/posts/posts";
import { Projects } from "@/projects/projects";
import { Letterboxd } from "@/watching/letterboxd";

// Builds `layer` for this request and runs the handler with its services.
// A layer that fails to build is a defect: the request ends with a 500.
export function perRequest<ROut, LayerError>(
	layer: Layer.Layer<ROut, LayerError>
) {
	return <E, R>(
		httpEffect: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>
	) =>
		Effect.gen(function* () {
			const memoMap = yield* Layer.makeMemoMap;
			const scope = yield* Effect.scope;

			const services = yield* Layer.buildWithMemoMap(
				layer,
				memoMap,
				scope
			).pipe(Effect.orDie);

			return yield* Effect.provideContext(httpEffect, services);
		});
}

export type PublicService = Posts | Projects | Letterboxd;

// The public services over the Worker's bindings, for the public API and the
// page renderer (src/server/pages.ts) to build per request. Building them
// reads no data: GitHub and Letterboxd are only called by what uses them.
export const PublicServiceLayer = Layer.mergeAll(
	Posts.layer,
	Projects.layer,
	Letterboxd.layer
).pipe(Layer.provide(WorkerEnv.layer));

// Provides the public pages' services to the public API's handlers.
export class PublicServices extends HttpApiMiddleware.Service<
	PublicServices,
	{ provides: PublicService }
>()("app/server/PublicServices") {
	// The services from `layer`, built per request.
	static readonly layerFrom = <E>(layer: Layer.Layer<PublicService, E>) =>
		Layer.succeed(PublicServices, perRequest(layer));

	static readonly layer = this.layerFrom(PublicServiceLayer);
}

export type AdminService = AdminPosts | MediaStore;

// Provides the admin's services to the admin API's handlers. It runs inside
// AdminAccess, so a request that fails the check never builds them.
export class AdminServices extends HttpApiMiddleware.Service<
	AdminServices,
	{ provides: AdminService }
>()("app/server/AdminServices") {
	static readonly layerFrom = <E>(layer: Layer.Layer<AdminService, E>) =>
		Layer.succeed(AdminServices, perRequest(layer));

	static readonly layer = this.layerFrom(
		Layer.mergeAll(AdminPosts.layer, MediaStore.layer).pipe(
			Layer.provide(WorkerEnv.layer)
		)
	);
}
