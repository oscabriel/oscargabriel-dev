import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { Router } from "effect/ui";
import { HtmlServer } from "effect/ui/html";

import { App } from "@/app";
import type { AppModel } from "@/app";
import { PublicContent } from "@/queries/public-content";
import { AppRoute } from "@/routes";
import { PublicContentLive } from "@/server/public-content";
import type { PublicService } from "@/server/request-services";
import { PublicServiceLayer, perRequest } from "@/server/request-services";

// The page renderer: `GET *`, after the API, media and PostHog routes.
//
// It does what `HtmlServerHttp.layerHttp` does (resolve the URL, redirect a
// normalised one, render under `Router.static`, set the status), except that
// it builds the render's services per request: workerd pins D1's I/O objects
// to the request that made them, and `layerHttp` shares one set across every
// request (see request-services.ts).

// How long the render waits for data before it ships the loading state and
// leaves the fetch to the client. D1 and the KV caches answer well inside it.
const RENDER_BUDGET = "2 seconds";

// The pages that read data at runtime. The rest (home, CV, gallery, the 404
// and the admin's shell) render from code alone, so building them never
// touches a binding. That matters for the prerendered ones: the build renders
// those in Node, where `cloudflare:workers` doesn't exist.
function readsData(route: AppRoute): boolean {
	return (
		AppRoute.guards.Blog(route) ||
		AppRoute.guards.Post(route) ||
		AppRoute.guards.Projects(route) ||
		AppRoute.guards.Watching(route)
	);
}

// PublicContent for a page that reads none: never called, since those
// pages declare no query. It fails loudly if one ever does, rather than
// reaching for a binding during a prerender.
const NoPublicContent = Layer.succeed(
	PublicContent,
	PublicContent.of({
		listPosts: Effect.die(new Error("This page reads no posts")),
		postBySlug: () => Effect.die(new Error("This page reads no post")),
		listProjects: Effect.die(new Error("This page reads no projects")),
		diary: Effect.die(new Error("This page reads no diary")),
	})
);

// The HttpClient the admin's layer asks for. The admin is provided with
// `server: false`, so its layer is never built here and nothing calls this;
// the server renders its fallback instead.
export const NoHttpClient = Layer.succeed(
	HttpClient.HttpClient,
	HttpClient.make(() =>
		Effect.die(new Error("The server renders no page that calls an API"))
	)
);

// The status for a rendered page: 404 for an address with no page and for
// a post that doesn't exist (the root learns that from its `post` query).
export function statusOf(route: AppRoute, model: AppModel | undefined): number {
	if (AppRoute.guards.NotFound(route)) {
		return 404;
	}

	if (
		AppRoute.guards.Post(route) &&
		model !== undefined &&
		model.missingSlug === route.params.slug
	) {
		return 404;
	}

	return 200;
}

const render = HtmlServer.renderToHtml(App, Router.props(AppRoute), {
	budget: RENDER_BUDGET,
});

// Fills index.html with a render.
type Document = (rendered: HtmlServer.Rendered<AppModel>) => string;

// Serves the app's pages, filling `document` (index.html) with each render.
export function PageRoutes(document: Document) {
	return PageRoutesFrom(document, PublicServiceLayer);
}

// The same over other public services: the tests' fakes of D1 and KV.
export function PageRoutesFrom<E>(
	document: Document,
	publicServices: Layer.Layer<PublicService, E>
) {
	return HttpRouter.add(
		"GET",
		"*",
		(request: HttpServerRequest.HttpServerRequest) => {
			const resolved = AppRoute.resolve(request.url);

			// The catch-all route parses every path, so this is a URL outside
			// the routes' base, which has none.
			if (Option.isNone(resolved)) {
				return Effect.succeed(
					HttpServerResponse.text("Not found", { status: 404 })
				);
			}

			const { invalid, redirected, route } = resolved.value;

			// A trailing slash or another non-canonical form: a permanent move to
			// the printed route. Search params that fail to decode are dropped
			// with a temporary one, since they may decode once the routes change.
			if (redirected || invalid.length > 0) {
				return Effect.succeed(
					HttpServerResponse.redirect(AppRoute.print(route), {
						status: invalid.length > 0 ? 302 : 301,
					})
				);
			}

			const services = Layer.mergeAll(
				Router.static({ routes: AppRoute, url: request.url }),
				NoHttpClient,
				readsData(route)
					? PublicContentLive.pipe(Layer.provide(publicServices))
					: NoPublicContent
			);

			return Effect.gen(function* () {
				const rendered = yield* render;
				const prerendering = yield* HtmlServer.Static;

				// A prerendered page is written once and served as a file, so one
				// that rendered nothing, or with a failure, fails the build (the
				// plugin stops on any status but 200 and 404) instead of shipping.
				if (
					prerendering &&
					(rendered.html === "" || rendered.failures.length > 0)
				) {
					yield* Effect.logError(
						"Refusing to prerender a broken page",
						rendered.failures
					);

					return HttpServerResponse.text(`Prerendering ${request.url} failed`, {
						status: 500,
					});
				}

				return HttpServerResponse.text(document(rendered), {
					status: statusOf(route, rendered.model),
					contentType: "text/html; charset=utf-8",
				});
			}).pipe(
				perRequest(services),
				Effect.withSpan("pages.render", {
					attributes: { route: route._tag },
				})
			);
		}
	);
}
