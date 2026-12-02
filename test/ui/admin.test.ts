import { describe, expect, test } from "bun:test";

import * as Effect from "effect/Effect";
import type * as HttpClient from "effect/http/HttpClient";
import type * as Scope from "effect/Scope";
import { TestClock } from "effect/testing";
import { Query, Router } from "effect/ui";
import {
	HtmlLocator,
	HtmlPlay,
	TestFiles,
	TestGlobalEvents,
	TestHtmlHost,
	TestMediaQueries,
} from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { patchStatus } from "@/admin/post-editor";
import { App } from "@/app";
import type { AdminPostSummary } from "@/domain/post";
import { MAX_BODY_BYTES } from "@/media/limits";
import { ListAdminPosts } from "@/queries/admin";
import type { PublicContent } from "@/queries/public-content";
import { AppRoute } from "@/routes";

import { makeTestContent } from "../support/content";
import { draft } from "../support/posts";
import { withHarness } from "../support/server";
import type { Harness } from "../support/server";

// The admin on TestHost: the real app, its admin chunk and its Commands,
// over the real admin API served in memory (Access is the dev bypass). The
// router is in memory, so a link is followed with `router.navigate`.

type AdminServices =
	| TestHost.TestHost
	| TestHtmlHost.TestHtmlHost
	| TestGlobalEvents.TestGlobalEvents
	| TestFiles.TestFiles
	| TestMediaQueries.TestMediaQueries
	| Router.Services
	| HttpClient.HttpClient
	| PublicContent
	| Scope.Scope;

async function runAdmin<A, E, UrlError>(
	url: (harness: Harness) => Effect.Effect<string, UrlError>,
	body: (harness: Harness) => Effect.Effect<A, E, AdminServices>
): Promise<A> {
	return await withHarness((harness) =>
		Effect.gen(function* () {
			const start = yield* url(harness).pipe(Effect.orDie);

			return yield* body(harness).pipe(
				Effect.scoped,
				Effect.provide([
					TestHost.layer(),
					TestHtmlHost.layer(),
					TestGlobalEvents.layer,
					TestFiles.layer,
					TestMediaQueries.layer,
					Router.memory({ routes: AppRoute, url: start }),
					TestClock.layer(),
					makeTestContent().layer,
					harness.browserClientLayer,
				])
			);
		})
	);
}

const title = HtmlLocator.role("textbox", { name: "Title" });
const slug = HtmlLocator.label("Slug");
const summary = HtmlLocator.label("Summary");
const body = HtmlLocator.label("Body");
const status = HtmlLocator.role("status");

// A PNG signature and a little padding: enough for the server's sniffer.
const PNG_BYTES = Uint8Array.of(
	0x89,
	0x50,
	0x4e,
	0x47,
	0x0d,
	0x0a,
	0x1a,
	0x0a,
	0,
	0,
	0,
	0,
	0
);

// Saves the test post and returns its editor's URL.
function openPost(adminClient: Harness["adminClient"]) {
	return adminClient.posts
		.create({ payload: draft() })
		.pipe(
			Effect.map((post) => AppRoute.AdminPost.href({ params: { id: post.id } }))
		);
}

describe("the admin", () => {
	test("writes a new draft and moves to its URL once it's saved", async () => {
		const result = await runAdmin(
			() => Effect.succeed("/admin/posts/new"),
			({ adminClient }) =>
				Effect.gen(function* () {
					const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
					const router = yield* Router.Router;

					yield* play.expect(status).toHaveText("New draft · Not saved yet");
					yield* play.type(title, "A post\nabout things");
					yield* play.expect(slug).toHaveValue("a-post-about-things");
					yield* play.type(body, "Some *words*.");
					yield* play.expect(status).toHaveText("New draft · Unsaved changes");

					// Ctrl+S saves from anywhere on the page.
					yield* play.press("s", { ctrl: true });
					yield* TestHost.settle;

					const posts = yield* adminClient.posts.list();

					yield* play.expect(status).toHaveText("Draft · All changes saved");
					yield* play
						.expect(HtmlLocator.role("link", { name: /A post about things/u }))
						.toExist();

					return { posts, url: router.location().url };
				})
		);

		expect(
			result.posts.map((post) => [post.title, post.slug, post.status])
		).toEqual([["A post about things", "a-post-about-things", "draft"]]);
		expect(result.url).toBe(`/admin/posts/${result.posts[0]?.id}`);
	});

	test("saves an edit with the Save button", async () => {
		const result = await runAdmin(
			({ adminClient }) => openPost(adminClient),
			({ adminClient }) =>
				Effect.gen(function* () {
					const play = yield* HtmlPlay.make(App, Router.props(AppRoute));

					yield* play.expect(status).toHaveText("Draft · All changes saved");
					yield* play.expect(title).toHaveValue("Hello world");
					yield* play.type(summary, "A better summary");
					yield* play.expect(status).toHaveText("Draft · Unsaved changes");
					yield* play.click(HtmlLocator.role("button", { name: "Save" }));
					yield* play.expect(status).toHaveText("Draft · All changes saved");

					const [post] = yield* adminClient.posts.list();

					return yield* adminClient.posts.byId({
						params: { id: post?.id ?? 0 },
					});
				})
		);

		expect(result.summary).toBe("A better summary");
		expect(result.body).toBe(draft().body);
	});

	test("refuses a save over a newer version and says why", async () => {
		const result = await runAdmin(
			({ adminClient }) => openPost(adminClient),
			({ adminClient, env }) =>
				Effect.gen(function* () {
					const play = yield* HtmlPlay.make(App, Router.props(AppRoute));

					yield* play.expect(status).toHaveText("Draft · All changes saved");

					// Someone (an agent, the terminal) saved the post since it opened.
					env.db.sqlite.run("UPDATE posts SET updated_at = updated_at + 60");

					yield* play.type(body, "My version.");
					yield* play.press("s", { ctrl: true });

					yield* play
						.expect(HtmlLocator.role("alert"))
						.toHaveText(
							"The post didn’t save: it changed somewhere else since you opened it, maybe from the terminal. Copy your text, reload the page and paste it back in."
						);
					// The text stays, unsaved.
					yield* play.expect(body).toHaveValue("My version.");
					yield* play.expect(status).toHaveText("Draft · Unsaved changes");

					const [post] = yield* adminClient.posts.list();

					return yield* adminClient.posts.byId({
						params: { id: post?.id ?? 0 },
					});
				})
		);

		expect(result.body).toBe(draft().body);
	});

	test("points at a slug another post has", async () => {
		await runAdmin(
			({ adminClient }) =>
				Effect.gen(function* () {
					yield* adminClient.posts.create({
						payload: draft({ slug: "taken", title: "First" }),
					});

					return "/admin/posts/new";
				}),
			() =>
				Effect.gen(function* () {
					const play = yield* HtmlPlay.make(App, Router.props(AppRoute));

					yield* play.click(HtmlLocator.role("button", { name: "Save" }));
					yield* play.expect(Locator.text("Give the post a title.")).toExist();

					yield* play.type(title, "Second");
					yield* play.type(slug, "taken");
					yield* play.click(HtmlLocator.role("button", { name: "Save" }));
					yield* play
						.expect(Locator.text("Another post already uses this slug."))
						.toExist();
					yield* play.expect(slug).toHaveAttribute("aria-invalid", "true");
				})
		);
	});

	test("publishes a draft and unpublishes it from the menu", async () => {
		const result = await runAdmin(
			({ adminClient }) => openPost(adminClient),
			({ adminClient }) =>
				Effect.gen(function* () {
					const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
					const postLink = HtmlLocator.role("link", { name: /Hello world/u });

					yield* play.expect(postLink).toHaveText(/Draft$/u);
					yield* play.click(HtmlLocator.role("button", { name: "Publish" }));
					yield* play
						.expect(status)
						.toHaveText("Published · All changes saved");
					yield* play
						.expect(Locator.inside(postLink, Locator.text("Draft")))
						.toBeAbsent();

					const published = yield* adminClient.posts.list();

					yield* play.click(
						HtmlLocator.role("button", { name: "More actions" })
					);
					yield* play.click(
						HtmlLocator.role("menuitem", { name: "Unpublish" })
					);
					yield* play.expect(status).toHaveText("Draft · All changes saved");
					yield* play.expect(postLink).toHaveText(/Draft$/u);

					const unpublished = yield* adminClient.posts.list();

					return { published, unpublished };
				})
		);

		expect(result.published[0]?.status).toBe("published");
		expect(result.published[0]?.publishedAt).not.toBeNull();
		expect(result.unpublished[0]?.status).toBe("draft");
		// The first publish date stays, for a republish.
		expect(result.unpublished[0]?.publishedAt).toEqual(
			result.published[0]?.publishedAt ?? null
		);
	});

	test("deletes a post after asking, and goes back to the list", async () => {
		const result = await runAdmin(
			({ adminClient }) => openPost(adminClient),
			({ adminClient }) =>
				Effect.gen(function* () {
					const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
					const router = yield* Router.Router;

					yield* play.click(
						HtmlLocator.role("button", { name: "More actions" })
					);
					yield* play.click(
						HtmlLocator.role("menuitem", { name: "Delete post…" })
					);
					yield* play
						.expect(
							HtmlLocator.role("alertdialog", { name: "Delete “Hello world”?" })
						)
						.toExist();
					yield* play.click(HtmlLocator.role("button", { name: "Keep post" }));
					yield* play.expect(HtmlLocator.role("alertdialog")).toBeAbsent();

					yield* play.click(
						HtmlLocator.role("button", { name: "More actions" })
					);
					yield* play.click(
						HtmlLocator.role("menuitem", { name: "Delete post…" })
					);
					yield* play.click(
						HtmlLocator.role("button", { name: "Delete post" })
					);
					yield* play.expect(Locator.text("No posts yet")).toExist();

					return {
						url: router.location().url,
						posts: yield* adminClient.posts.list(),
					};
				})
		);

		expect(result.url).toBe("/admin");
		expect(result.posts).toEqual([]);
	});

	test("asks before leaving unsaved changes", async () => {
		const result = await runAdmin(
			({ adminClient }) => openPost(adminClient),
			() =>
				Effect.gen(function* () {
					const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
					const router = yield* Router.Router;

					const discard = HtmlLocator.role("alertdialog", {
						name: "Discard unsaved changes?",
					});

					yield* play.type(title, "Hello again");

					// Following a link while dirty is held, and the editor asks.
					yield* router.navigate("/admin");
					yield* TestHost.settle;
					yield* play.expect(discard).toExist();
					const held = router.location().url;

					yield* play.click(
						HtmlLocator.role("button", { name: "Keep editing" })
					);
					yield* play.expect(discard).toBeAbsent();
					yield* play.expect(title).toHaveValue("Hello again");

					yield* router.navigate("/admin");
					yield* TestHost.settle;
					yield* play.click(
						HtmlLocator.role("button", { name: "Discard changes" })
					);
					yield* play
						.expect(Locator.text("Pick up where you left off"))
						.toExist();

					return { held, left: router.location().url };
				})
		);

		expect(result.held).toMatch(/^\/admin\/posts\/\d+$/u);
		expect(result.left).toBe("/admin");
	});

	test("previews the body once typing pauses, beside the text on a wide screen", async () => {
		await runAdmin(
			({ adminClient }) => openPost(adminClient),
			() =>
				Effect.gen(function* () {
					const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
					const preview = HtmlLocator.role("region", { name: "Preview" });

					const heading = Locator.inside(
						preview,
						HtmlLocator.role("heading", { name: "Fresh heading" })
					);

					// Narrow: the preview waits to be asked for.
					yield* play.expect(preview).toBeAbsent();

					yield* TestMediaQueries.set("(min-width: 80rem)", true);
					yield* TestHost.settle;
					yield* play
						.expect(
							Locator.inside(
								preview,
								HtmlLocator.role("heading", { name: "Hello world" })
							)
						)
						.toExist();

					yield* play.type(body, "## Fresh heading\n\nWords.");
					yield* play.expect(heading).toBeAbsent();

					yield* TestClock.adjust("150 millis");
					yield* TestHost.settle;
					yield* play.expect(heading).toExist();

					// Markdown the blog can't render says where, instead of a blank.
					yield* play.type(body, "<div>\n");
					yield* TestClock.adjust("150 millis");
					yield* TestHost.settle;
					yield* play
						.expect(Locator.inside(preview, HtmlLocator.role("alert")))
						.toExist();
				})
		);
	});

	test("refuses a file that isn't an image, or is too large, before uploading", async () => {
		await runAdmin(
			() => Effect.succeed("/admin/posts/new"),
			() =>
				Effect.gen(function* () {
					const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
					const problem = HtmlLocator.role("alert");

					yield* play.click(
						HtmlLocator.role("button", { name: "Add a header image" })
					);

					yield* play.click(
						HtmlLocator.role("button", { name: "Upload and use" })
					);
					yield* play.expect(problem).toHaveText("Choose an image file first.");

					yield* play.click(HtmlLocator.role("button", { name: "Image file" }));
					yield* TestFiles.choose([
						new File(["just text"], "notes.txt", { type: "text/plain" }),
					]);
					yield* play
						.expect(problem)
						.toHaveText(
							"That file isn’t a PNG, JPEG, GIF, WebP or AVIF image."
						);

					yield* play.click(HtmlLocator.role("button", { name: "Image file" }));
					yield* TestFiles.choose([
						new File([new Uint8Array(MAX_BODY_BYTES + 1)], "huge.png", {
							type: "image/png",
						}),
					]);
					yield* play.expect(problem).toHaveText("Images must be under 5 MB.");
				})
		);
	});

	test("uploads an image with its alt text and uses it as the header", async () => {
		const result = await runAdmin(
			() => Effect.succeed("/admin/posts/new"),
			({ adminClient }) =>
				Effect.gen(function* () {
					const play = yield* HtmlPlay.make(App, Router.props(AppRoute));

					yield* play.click(
						HtmlLocator.role("button", { name: "Add a header image" })
					);
					yield* play.click(HtmlLocator.role("button", { name: "Image file" }));
					yield* TestFiles.choose([
						new File([PNG_BYTES], "photo.png", { type: "image/png" }),
					]);
					yield* play.click(
						HtmlLocator.role("button", { name: "Upload and use" })
					);
					yield* play
						.expect(HtmlLocator.role("alert"))
						.toHaveText("Add alt text describing the image.");

					yield* play.type(HtmlLocator.label("Alt text"), "A test photo");
					yield* play.click(
						HtmlLocator.role("button", { name: "Upload and use" })
					);
					yield* play.expect(Locator.text("Alt text: A test photo")).toExist();
					yield* play
						.expect(HtmlLocator.role("button", { name: "Change image" }))
						.toExist();

					return yield* adminClient.media.list();
				})
		);

		expect(result.map((file) => file.alt)).toEqual(["A test photo"]);
	});
});

function row(id: number, postStatus: "draft" | "published"): AdminPostSummary {
	return {
		id,
		slug: `post-${id}`,
		title: `Post ${id}`,
		status: postStatus,
		publishedAt:
			postStatus === "published" ? new Date("2026-11-01T00:00:00Z") : null,
		updatedAt: new Date("2026-11-01T00:00:00Z"),
	};
}

describe("the admin's optimistic updates", () => {
	test("publishing marks only that row published, keeping a first date", () => {
		const rows = [row(1, "draft"), row(2, "draft"), row(3, "published")];

		const patched = Query.applyPatches(
			patchStatus(1, "published"),
			ListAdminPosts,
			{},
			rows
		);

		expect(patched.map((post) => post.status)).toEqual([
			"published",
			"draft",
			"published",
		]);
		expect(patched[0]?.publishedAt).toBeInstanceOf(Date);
		expect(patched[1]).toBe(rows[1]);
	});

	test("unpublishing keeps the first publish date", () => {
		const rows = [row(3, "published")];

		const patched = Query.applyPatches(
			patchStatus(3, "draft"),
			ListAdminPosts,
			{},
			rows
		);

		expect(patched[0]?.status).toBe("draft");
		expect(patched[0]?.publishedAt).toEqual(rows[0]?.publishedAt ?? null);
	});
});
