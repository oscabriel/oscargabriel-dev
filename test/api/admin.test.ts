import { describe, expect, test } from "bun:test";

import * as Effect from "effect/Effect";

import type { PostDraft, PostUpdate } from "@/domain/post";
import {
	PostChanged,
	PostIdNotFound,
	SlugTaken,
	UnsupportedMarkdown,
} from "@/domain/post";
import { MAX_BODY_BYTES } from "@/media/limits";

import { expectInstance } from "../support/expect";
import { draft } from "../support/posts";
import { withHarness } from "../support/server";

const MILLIS_PER_SECOND = 1000;

function unixSeconds(date: Date) {
	return Math.floor(date.getTime() / MILLIS_PER_SECOND);
}

function json(method: string, body: PostDraft | PostUpdate): RequestInit {
	return {
		method,
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	};
}

interface StoredRendering {
	readonly doc: string | null;
	readonly code: string | null;
}

describe("AdminApi posts", () => {
	test("creates, reads, lists, publishes, unpublishes and removes", async () => {
		const result = await withHarness(({ adminClient }) =>
			Effect.gen(function* () {
				const created = yield* adminClient.posts.create({ payload: draft() });

				const read = yield* adminClient.posts.byId({
					params: { id: created.id },
				});

				const published = yield* adminClient.posts.publish({
					params: { id: created.id },
				});

				const unpublished = yield* adminClient.posts.unpublish({
					params: { id: created.id },
				});

				const list = yield* adminClient.posts.list();

				const removed = yield* adminClient.posts.remove({
					params: { id: created.id },
				});

				const gone = yield* adminClient.posts
					.byId({ params: { id: created.id } })
					.pipe(Effect.flip);

				return { created, read, published, unpublished, list, removed, gone };
			})
		);

		expect(result.read).toEqual(result.created);
		expect(result.published.status).toBe("published");
		expect(result.published.publishedAt).toBeInstanceOf(Date);
		// Unpublishing keeps the first publish date.
		expect(result.unpublished).toEqual({
			...result.published,
			status: "draft",
		});
		expect(result.list.map((post) => post.slug)).toEqual(["hello-world"]);
		expect(result.removed).toEqual({ id: result.created.id });
		expectInstance(result.gone, PostIdNotFound);
	});

	test("updates when the base matches and answers 412 PostChanged when not", async () => {
		const result = await withHarness(({ adminClient, fetch }) =>
			Effect.gen(function* () {
				const created = yield* adminClient.posts.create({ payload: draft() });
				const base = unixSeconds(created.updatedAt);

				const updated = yield* adminClient.posts.update({
					params: { id: created.id },
					payload: { ...draft({ title: "Renamed" }), baseUpdatedAt: base },
				});

				const stale = yield* adminClient.posts
					.update({
						params: { id: created.id },
						payload: { ...draft(), baseUpdatedAt: base - 1 },
					})
					.pipe(Effect.flip);

				const response = yield* Effect.promise(
					async () =>
						await fetch(
							`/api/admin/posts/${created.id}`,
							json("PUT", { ...draft(), baseUpdatedAt: base - 1 })
						)
				);

				const unchanged = yield* adminClient.posts.byId({
					params: { id: created.id },
				});

				return { updated, stale, status: response.status, unchanged };
			})
		);

		expect(result.updated.title).toBe("Renamed");
		expectInstance(result.stale, PostChanged);
		expect(result.status).toBe(412);
		expect(result.unchanged.title).toBe("Renamed");
	});

	test("overwrites without a base", async () => {
		const title = await withHarness(({ adminClient }) =>
			Effect.gen(function* () {
				const created = yield* adminClient.posts.create({ payload: draft() });

				const updated = yield* adminClient.posts.update({
					params: { id: created.id },
					payload: draft({ title: "Forced" }),
				});

				return updated.title;
			})
		);

		expect(title).toBe("Forced");
	});

	test("answers 409 SlugTaken, 404 PostIdNotFound and 422 UnsupportedMarkdown", async () => {
		const result = await withHarness(({ adminClient, fetch }) =>
			Effect.gen(function* () {
				yield* adminClient.posts.create({ payload: draft() });

				const taken = yield* adminClient.posts
					.create({ payload: draft() })
					.pipe(Effect.flip);

				const takenResponse = yield* Effect.promise(
					async () => await fetch("/api/admin/posts", json("POST", draft()))
				);

				const missing = yield* adminClient.posts
					.update({ params: { id: 999 }, payload: draft({ slug: "other" }) })
					.pipe(Effect.flip);

				const missingResponse = yield* Effect.promise(
					async () =>
						await fetch("/api/admin/posts/999/publish", { method: "POST" })
				);

				const unsupported = yield* adminClient.posts
					.create({
						payload: draft({ slug: "html", body: "Intro\n\n<div>raw</div>\n" }),
					})
					.pipe(Effect.flip);

				const unsupportedResponse = yield* Effect.promise(
					async () =>
						await fetch(
							"/api/admin/posts",
							json("POST", draft({ slug: "html", body: "<aside>no</aside>\n" }))
						)
				);

				return {
					taken,
					takenStatus: takenResponse.status,
					missing,
					missingStatus: missingResponse.status,
					unsupported,
					unsupportedStatus: unsupportedResponse.status,
				};
			})
		);

		expect(expectInstance(result.taken, SlugTaken).slug).toBe("hello-world");
		expect(result.takenStatus).toBe(409);
		expect(expectInstance(result.missing, PostIdNotFound).id).toBe(999);
		expect(result.missingStatus).toBe(404);
		expect(expectInstance(result.unsupported, UnsupportedMarkdown).line).toBe(
			3
		);
		expect(result.unsupportedStatus).toBe(422);
	});

	test("refuses a body over the cap with 413", async () => {
		const body = JSON.stringify(
			draft({ body: "x".repeat(MAX_BODY_BYTES + 1) })
		);

		const status = await withHarness(({ fetch }) =>
			Effect.gen(function* () {
				const response = yield* Effect.promise(
					async () =>
						await fetch("/api/admin/posts", {
							method: "POST",
							headers: {
								"content-type": "application/json",
								"content-length": String(body.length),
							},
							body,
						})
				);

				return response.status;
			})
		);

		expect(status).toBe(413);
	});

	test("rerender fills doc and code, keeps updatedAt, and reports bodies it can't parse", async () => {
		const result = await withHarness(({ adminClient, publicClient, env }) =>
			Effect.gen(function* () {
				const created = yield* adminClient.posts.create({
					payload: draft({ body: "# Title\n\n```js\nlet a\n```\n" }),
				});

				yield* adminClient.posts.publish({ params: { id: created.id } });
				env.db.sqlite.run("UPDATE posts SET doc = NULL, code = NULL");
				// A row from before the parser existed, with Markdown it rejects.
				env.db.sqlite.run(
					"INSERT INTO posts (slug, title, summary, body, html, toc) VALUES ('legacy', 'Legacy', '', '<b>raw</b>', '', '[]')"
				);

				const report = yield* adminClient.posts.rerender();

				const row = env.db.sqlite
					.query<StoredRendering, [number]>(
						"SELECT doc, code FROM posts WHERE id = ?"
					)
					.get(created.id);

				const after = yield* adminClient.posts.byId({
					params: { id: created.id },
				});

				const post = yield* publicClient.posts.bySlug({
					params: { slug: "hello-world" },
				});

				return { created, report, row, after, post };
			})
		);

		expect(result.report.rendered).toBe(1);
		expect(result.report.failed.map(({ id, slug }) => ({ id, slug }))).toEqual([
			{ id: 2, slug: "legacy" },
		]);
		expect(result.report.failed[0]?.message).toContain('"html"');
		expect(result.row?.doc).toBeString();
		expect(result.row?.code).toBeString();
		expect(result.after.updatedAt).toEqual(result.created.updatedAt);
		expect(result.post.content.code[0]?.language).toBe("javascript");
	});
});
