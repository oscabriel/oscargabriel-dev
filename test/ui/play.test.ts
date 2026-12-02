import { describe, expect, test } from "bun:test";

import * as Effect from "effect/Effect";
import type * as HttpClient from "effect/http/HttpClient";
import type * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay, TestHtmlHost } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { App } from "@/app";
import { FollowReader } from "@/components/table-of-contents";
import type { PublicContent } from "@/queries/public-content";
import { AppRoute } from "@/routes";
import { NoHttpClient } from "@/server/pages";

import { makeTestContent } from "../support/content";

// The app on TestHost: the real components, routes and queries, over
// PublicContent's fakes. Mounts are recorded, not run, so the thumb index's
// reading of the page is stood in for with `mounted`.

async function runApp<A, E>(
	url: string,
	content: Layer.Layer<PublicContent>,
	body: Effect.Effect<
		A,
		E,
		| TestHost.TestHost
		| Router.Services
		| HttpClient.HttpClient
		| PublicContent
		| Scope.Scope
		| TestHtmlHost.TestHtmlHost
	>
): Promise<A> {
	return await body.pipe(
		Effect.scoped,
		Effect.provide([
			TestHost.layer(),
			TestHtmlHost.layer(),
			Router.memory({ routes: AppRoute, url }),
			TestClock.layer(),
			content,
			// The public pages call no API; the admin has its own tests.
			NoHttpClient,
		]),
		Effect.runPromise
	);
}

// TestHost has no document to catch a link's click, as the browser host
// does, so a step follows the link through the router.
function follow(
	play: Pick<HtmlPlay.HtmlPlay<unknown, unknown, unknown>, "expect">,
	router: Router.Router,
	link: Locator.Locator,
	href: string
) {
	return Effect.gen(function* () {
		yield* play.expect(link).toHaveAttribute("href", href);
		yield* router.navigate(href);
		yield* TestHost.settle;
	});
}

const leafIndex = HtmlLocator.role("navigation", { name: "In this post" });

function inLeafIndex(locator: Locator.Locator): Locator.Locator {
	return Locator.inside(leafIndex, locator);
}

describe("reading the site", () => {
	test("turns from the contents to a post, to the next, and back", async () => {
		const content = makeTestContent();

		await runApp(
			"/",
			content.layer,
			Effect.gen(function* () {
				const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
				const router = yield* Router.Router;

				yield* follow(
					play,
					router,
					HtmlLocator.role("link", { name: "Writing" }),
					"/blog"
				);
				yield* play
					.expect(HtmlLocator.role("heading", { name: "Writing" }))
					.toExist();
				yield* play
					.expect(HtmlLocator.role("link", { name: "Writing" }))
					.toHaveAttribute("aria-current", "page");

				yield* follow(
					play,
					router,
					HtmlLocator.role("link", { name: /^A Tour/u }),
					"/blog/a-tour"
				);
				yield* play
					.expect(HtmlLocator.role("heading", { name: "A Tour", level: 1 }))
					.toExist();
				yield* play.expect(Locator.text("The plate's caption.")).toExist();
				yield* play.expect(leafIndex).toExist();

				// The list is newest first, so the tour turns back to the note.
				yield* follow(
					play,
					router,
					HtmlLocator.role("link", { name: "Turn back to A Note" }),
					"/blog/a-note"
				);
				yield* play
					.expect(HtmlLocator.role("heading", { name: "A Note", level: 1 }))
					.toExist();
				// A post with no sections has no thumb index.
				yield* play.expect(leafIndex).toBeAbsent();

				yield* router.back;
				yield* TestHost.settle;
				yield* play
					.expect(HtmlLocator.role("heading", { name: "A Tour", level: 1 }))
					.toExist();
			})
		);

		// Each page fetched once: going back read the post from the cache, and
		// the post's turn reused the contents page's list.
		expect(content.calls).toEqual([
			"listPosts",
			"postBySlug:a-tour",
			"postBySlug:a-note",
		]);
	});

	test("renders No such page for a slug no post has", async () => {
		await runApp(
			"/blog/no-such-post",
			makeTestContent().layer,
			Effect.gen(function* () {
				const play = yield* HtmlPlay.make(App, Router.props(AppRoute));

				yield* TestHost.settle;
				yield* play
					.expect(HtmlLocator.role("heading", { name: "No such page" }))
					.toExist();
				expect(play.root.model()?.missingSlug).toBe("no-such-post");
			})
		);
	});
});

describe("the thumb index", () => {
	test("points at the reader's place, at its h2 while folded", async () => {
		await runApp(
			"/blog/a-tour",
			makeTestContent().layer,
			Effect.gen(function* () {
				const play = yield* HtmlPlay.make(App, Router.props(AppRoute));

				const firstSteps = inLeafIndex(
					HtmlLocator.role("link", { name: "First Steps" })
				);

				const goingFurther = inLeafIndex(
					HtmlLocator.role("link", { name: "Going Further" })
				);

				const toggle = inLeafIndex(
					HtmlLocator.role("button", { name: "Subsections of Going Further" })
				);

				yield* TestHost.settle;
				// Every section starts folded to its h2.
				yield* play.expect(toggle).toHaveAttribute("aria-expanded", "false");
				yield* play.expect(firstSteps).toBeAbsent();

				// The reader scrolls into an h3 of a folded section.
				yield* play.mounted(leafIndex, FollowReader, "first-steps");
				yield* play
					.expect(goingFurther)
					.toHaveAttribute("aria-current", "location");

				// Unfolded, the h3 itself is the place.
				yield* play.click(toggle);
				yield* play.expect(toggle).toHaveAttribute("aria-expanded", "true");
				yield* play
					.expect(firstSteps)
					.toHaveAttribute("aria-current", "location");
				yield* play.expect(goingFurther).toHaveAttribute("aria-current", false);

				// Back above the first heading, nothing is pointed at.
				yield* play.mounted(leafIndex, FollowReader, null);
				yield* play.expect(firstSteps).toHaveAttribute("aria-current", false);

				// Folding again hides the h3s.
				yield* play.click(toggle);
				yield* play.expect(firstSteps).toBeAbsent();
			})
		);
	});

	test("the phone's list folds and unfolds on its own", async () => {
		await runApp(
			"/blog/a-tour",
			makeTestContent().layer,
			Effect.gen(function* () {
				const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
				const phoneList = HtmlLocator.role("group");

				const toggle = Locator.inside(
					phoneList,
					HtmlLocator.role("button", { name: "Subsections of Going Further" })
				);

				yield* TestHost.settle;
				yield* play.click(toggle);
				yield* play.expect(toggle).toHaveAttribute("aria-expanded", "true");
				// The leaf's index keeps its own fold.
				yield* play
					.expect(
						inLeafIndex(
							HtmlLocator.role("button", {
								name: "Subsections of Going Further",
							})
						)
					)
					.toHaveAttribute("aria-expanded", "false");
			})
		);
	});
});
