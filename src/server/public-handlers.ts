import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as Layer from "effect/Layer";

import { Posts } from "@/posts/posts";
import { Projects } from "@/projects/projects";
import { ServerPublicApi } from "@/server/api";
import { Letterboxd } from "@/watching/letterboxd";

const PostsHandlers = HttpApiBuilder.group(
	ServerPublicApi,
	"posts",
	(handlers) =>
		handlers
			.handle("list", () =>
				Effect.gen(function* () {
					return yield* (yield* Posts).listPublished;
				})
			)
			.handle("bySlug", ({ params }) =>
				Effect.gen(function* () {
					return yield* (yield* Posts).bySlug(params.slug);
				})
			)
);

const ProjectsHandlers = HttpApiBuilder.group(
	ServerPublicApi,
	"projects",
	(handlers) =>
		handlers.handle("list", () =>
			Effect.gen(function* () {
				return yield* (yield* Projects).list();
			})
		)
);

const WatchingHandlers = HttpApiBuilder.group(
	ServerPublicApi,
	"watching",
	(handlers) =>
		handlers.handle("diary", () =>
			Effect.gen(function* () {
				return yield* (yield* Letterboxd).diary();
			})
		)
);

// Every public group's handlers. They need PublicServices, the middleware
// that builds their services per request.
export const PublicHandlers = Layer.mergeAll(
	PostsHandlers,
	ProjectsHandlers,
	WatchingHandlers
);
