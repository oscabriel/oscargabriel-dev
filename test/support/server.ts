import type * as Signature from "effect/crypto/Signature";
import * as Effect from "effect/Effect";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import * as References from "effect/References";
// The server's routes over local fakes, served in memory, with typed clients
// for both APIs. Only the edges are faked: D1, R2, KV, Access's key set,
// GitHub, Letterboxd and PostHog. The handlers, middleware, services and
// routes are the production ones.
import type { HtmlServer } from "effect/ui/html";

import { AdminApi } from "@/api/admin-api";
import { PublicApi } from "@/api/public-api";
import type { AppModel } from "@/app";
import type { Diary } from "@/domain/diary";
import type { Project } from "@/domain/project";
import { MediaStore } from "@/media/media-store";
import { AdminPosts } from "@/posts/admin-posts";
import { Posts } from "@/posts/posts";
import { Projects } from "@/projects/projects";
import type { AccessConfig } from "@/server/access";
import { AdminAccessLive, WebCryptoSignature } from "@/server/access";
import { AdminBodyLimit } from "@/server/body-limit";
import { IngestRouteFrom } from "@/server/ingest-route";
import { MediaRoute, mediaRouteEnv } from "@/server/media-route";
import { PageRoutesFrom } from "@/server/pages";
import { AdminServices, PublicServices } from "@/server/request-services";
import { ApiRoutes } from "@/server/routes";
import { Letterboxd } from "@/watching/letterboxd";

import type { SigningKey } from "./access";
import {
	accessKeys,
	accessSettings,
	devAccess,
	generateSigningKey,
} from "./access";
import { createTestEnv } from "./env";

export const BASE_URL = "http://localhost:3005";

export const testProjects: readonly Project[] = [
	{
		title: "Test project",
		description: "A project",
		liveUrl: "https://example.com",
		repoOwner: "someone",
		repoName: "something",
		stats: { stars: 3, pushedAt: "2026-11-01T00:00:00Z" },
		updatedAt: new Date("2026-11-01T00:00:00Z"),
	},
];

export const testDiary: Diary = {
	profile: "https://letterboxd.com/someone/",
	available: true,
	entries: [],
	latestIsRecent: false,
};

const FakeProjects = Layer.succeed(Projects, {
	list: () => Effect.succeed([...testProjects]),
});

const FakeLetterboxd = Layer.succeed(Letterboxd, {
	diary: () => Effect.succeed(testDiary),
});

// index.html reduced to the parts a render fills.
function testDocument(rendered: HtmlServer.Rendered<AppModel>): string {
	return `<!doctype html><html ${rendered.htmlAttributes}><head>${rendered.head}</head><body ${rendered.bodyAttributes}><div id="app">${rendered.html}</div></body></html>`;
}

export interface HarnessOptions {
	// The Access config the admin API checks against. Defaults to the dev
	// bypass, so admin calls need no token.
	readonly access?: AccessConfig;
	// Answers the PostHog relay's upstream requests.
	readonly posthog?: (request: HttpClientRequest.HttpClientRequest) => Response;
}

function notFound() {
	return new Response("not found", { status: 404 });
}

export const makeHarness = Effect.fn("makeHarness")(function* (
	options: HarnessOptions = {}
) {
	const testEnv = createTestEnv();
	const signingKey: SigningKey = yield* generateSigningKey("access-key-1");
	const requests: HttpClientRequest.HttpClientRequest[] = [];
	const posthog = options.posthog ?? notFound;

	const PostHogClient = Layer.succeed(
		HttpClient.HttpClient,
		HttpClient.make((request) => {
			requests.push(request);

			return Effect.succeed(
				HttpClientResponse.fromWeb(request, posthog(request))
			);
		})
	);

	const publicServices = Layer.mergeAll(
		Posts.layer,
		FakeProjects,
		FakeLetterboxd
	).pipe(Layer.provide(testEnv.layer));

	const middleware = Layer.mergeAll(
		PublicServices.layerFrom(publicServices),
		AdminServices.layerFrom(
			Layer.mergeAll(AdminPosts.layer, MediaStore.layer).pipe(
				Layer.provide(testEnv.layer)
			)
		),
		AdminAccessLive.pipe(
			Layer.provide(
				Layer.mergeAll(
					accessSettings(options.access ?? devAccess),
					accessKeys(signingKey),
					WebCryptoSignature
				)
			)
		),
		AdminBodyLimit.layer
	);

	const routes = Layer.mergeAll(
		ApiRoutes.pipe(Layer.provide(middleware)),
		MediaRoute.pipe(Layer.provide(mediaRouteEnv(testEnv.layer))),
		IngestRouteFrom.pipe(Layer.provide(PostHogClient)),
		// Every other GET is a page, as in production (src/entry.server.ts).
		PageRoutesFrom(testDocument, publicServices)
	);

	const { handler, dispose } = HttpRouter.toWebHandler(routes, {
		disableLogger: true,
	});

	yield* Effect.addFinalizer(() => Effect.promise(dispose));

	// The server as a fetch function, for raw requests and for the clients.
	async function fetch(path: string, init?: RequestInit) {
		return await handler(new Request(new URL(path, BASE_URL), init));
	}

	const clientLayer = FetchHttpClient.layer.pipe(
		Layer.provide(
			Layer.succeed(
				FetchHttpClient.Fetch,
				Object.assign(
					async (input: RequestInfo | URL, init?: RequestInit) =>
						await handler(new Request(input, init)),
					{ preconnect: globalThis.fetch.preconnect }
				)
			)
		)
	);

	// What the browser has: an HttpClient that resolves the site's own paths,
	// which the admin's client calls without a base URL.
	const browserClientLayer = Layer.effect(
		HttpClient.HttpClient,
		HttpClient.HttpClient.useSync(
			HttpClient.mapRequest(HttpClientRequest.prependUrl(BASE_URL))
		)
	).pipe(Layer.provide(clientLayer));

	const { publicClient, adminClient } = yield* Effect.all(
		{
			publicClient: HttpApiClient.make(PublicApi, { baseUrl: BASE_URL }),
			adminClient: HttpApiClient.make(AdminApi, { baseUrl: BASE_URL }),
		},
		{ concurrency: "unbounded" }
	).pipe(
		// This harness is the tests' composition root.
		// oxlint-disable-next-line effecttsgo/strict-effect-provide
		Effect.provide(clientLayer)
	);

	return {
		env: testEnv,
		signingKey,
		fetch,
		publicClient,
		adminClient,
		browserClientLayer,
		// The requests the PostHog relay sent upstream.
		posthogRequests: requests,
	};
});

export type Harness = Effect.Success<ReturnType<typeof makeHarness>>;

// Runs a test body against a fresh harness. The server's warnings (rejected
// tokens, posts rendered on the fly) are what some tests provoke, so they are
// left out of the output.
export async function withHarness<A, E>(
	body: (harness: Harness) => Effect.Effect<A, E, Signature.Signature>,
	options?: HarnessOptions
): Promise<A> {
	return await Effect.runPromise(
		Effect.scoped(Effect.flatMap(makeHarness(options), body)).pipe(
			// oxlint-disable-next-line effecttsgo/strict-effect-provide
			Effect.provide(WebCryptoSignature),
			Effect.provideService(References.MinimumLogLevel, "Error")
		)
	);
}
