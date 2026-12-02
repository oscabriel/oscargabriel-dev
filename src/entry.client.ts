import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
// The browser entry: hydrates what the server (or the prerender) rendered,
// then starts analytics. The DevTools overlay is added by its Vite plugin in
// `vite dev` only (vite.config.ts), so nothing here names it.
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { startAnalytics } from "@/analytics/posthog";
import { App } from "@/app";
import { PublicContent } from "@/queries/public-content";
import { AppRoute } from "@/routes";

// The server's state, `<script type="application/json" id="state">`, decoded
// rather than cast: a page without one, or with one that doesn't parse, is a
// broken deploy and should say so.
const StateJson = Schema.fromJsonString(
	Schema.Record(Schema.String, Schema.Unknown)
);

const root = document.querySelector("#app");
const stateText = document.querySelector("#state")?.textContent;

if (root === null || stateText === null || stateText === undefined) {
	throw new Error("The page has no #app or #state to hydrate.");
}

const state = Schema.decodeSync(StateJson)(stateText);

const Main = Layer.effectDiscard(
	Effect.gen(function* () {
		const hydrated = yield* HtmlHydrate.hydrateEffect(
			App,
			Router.props(AppRoute),
			root,
			state
		);

		yield* hydrated.adopted;

		// After the page is live, so PostHog's weight stays out of what the
		// first paint waits for.
		yield* Effect.promise(startAnalytics);
	})
).pipe(
	Layer.provide([
		BrowserRouter.layer({ routes: AppRoute }),
		// The pages read posts, projects and the diary through /api here; the
		// server rendered them in process.
		PublicContent.layerHttp,
	]),
	// One HttpClient for the public pages and the admin (which reads
	// /api/admin with the author's Access session).
	Layer.provideMerge(FetchHttpClient.layer)
);

Effect.runFork(Layer.launch(Main));
