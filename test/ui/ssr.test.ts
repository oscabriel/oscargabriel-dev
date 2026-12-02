import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { GlobalRegistrator } from "@happy-dom/global-registrator";
import * as Effect from "effect/Effect";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { ssr } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { App } from "@/app";
import { AppRoute } from "@/routes";
import { NoHttpClient } from "@/server/pages";

import { makeTestContent } from "../support/content";

// Server render, then hydration in a fresh document: the client adopts
// what the server rendered, agrees on the head, and fetches nothing the
// server already sent. `ssr` needs a DOM, which Bun lacks, so happy-dom
// stands in for this file only; the other tests run without one, as the
// Worker does.

beforeAll(() => {
	GlobalRegistrator.register({ url: "http://localhost:3005/" });
});

afterAll(async () => {
	await GlobalRegistrator.unregister();
});

async function hydrate(url: string) {
	const content = makeTestContent();

	const result = await Effect.gen(function* () {
		const page = yield* ssr(App, Router.props(AppRoute));

		yield* TestHost.settle;

		return {
			html: page.html,
			adopted: page.adopted,
			misses: page.misses,
			fetches: page.root.fetches(),
			missingSlug: page.model?.missingSlug,
		};
	}).pipe(
		Effect.scoped,
		Effect.provide([
			TestHost.layer(),
			Router.memory({ routes: AppRoute, url }),
			TestClock.layer(),
			content.layer,
			NoHttpClient,
		]),
		Effect.runPromise
	);

	return { ...result, calls: content.calls };
}

describe("hydration", () => {
	test.each([
		["/", "HomePage", []],
		["/blog", "BlogIndexPage", ["listPosts"]],
		["/blog/a-tour", "PostPage", ["postBySlug:a-tour", "listPosts"]],
		["/projects", "ProjectsPage", ["listProjects"]],
		["/watching", "WatchingPage", ["diary"]],
		["/cv", "CvPage", []],
		["/gallery", "GalleryPage", []],
	])("adopts %s without fetching again", async (url, page, serverCalls) => {
		const hydrated = await hydrate(url);

		expect(hydrated.adopted).toContain("/App");
		expect(hydrated.adopted).toContain(`/App/${page}[${url}]`);
		expect(hydrated.misses).toEqual([]);
		expect(hydrated.fetches).toEqual([]);
		// Only the server read the content; the client read its state.
		expect(new Set(hydrated.calls)).toEqual(new Set(serverCalls));
		expect(hydrated.calls).toHaveLength(serverCalls.length);
	});

	test("adopts a missing post's 404 page", async () => {
		const page = await hydrate("/blog/no-such-post");

		expect(page.adopted).toContain("/App/PostPage[/blog/no-such-post]");
		expect(page.html).toContain("No such page");
		expect(page.missingSlug).toBe("no-such-post");
		expect(page.fetches).toEqual([]);
	});
});
