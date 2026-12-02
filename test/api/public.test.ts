import { describe, expect, test } from "bun:test";

import * as Effect from "effect/Effect";

import { PostNotFound } from "@/domain/post";

import { expectInstance } from "../support/expect";
import { draft } from "../support/posts";
import { testDiary, testProjects, withHarness } from "../support/server";

describe("PublicApi", () => {
	test("lists only published posts, newest first", async () => {
		const slugs = await withHarness(({ adminClient, publicClient }) =>
			Effect.gen(function* () {
				const first = yield* adminClient.posts.create({
					payload: draft({ slug: "first", title: "First" }),
				});

				yield* adminClient.posts.create({
					payload: draft({ slug: "unpublished", title: "Draft" }),
				});
				yield* adminClient.posts.publish({ params: { id: first.id } });

				const posts = yield* publicClient.posts.list();

				return posts.map((post) => post.slug);
			})
		);

		expect(slugs).toEqual(["first"]);
	});

	test("serves a published post with its stored rendering", async () => {
		const post = await withHarness(({ adminClient, publicClient }) =>
			Effect.gen(function* () {
				const created = yield* adminClient.posts.create({
					payload: draft({
						body: "## Setup\n\n```ts\nconst a = 1;\n```\n",
					}),
				});

				yield* adminClient.posts.publish({ params: { id: created.id } });

				return yield* publicClient.posts.bySlug({
					params: { slug: "hello-world" },
				});
			})
		);

		expect(post.title).toBe("Hello world");
		expect(post.publishedAt).toBeInstanceOf(Date);
		expect(post.content.toc).toEqual([
			{ id: "setup", text: "Setup", level: 2 },
		]);
		expect(post.content.code).toHaveLength(1);
		expect(post.content.doc.blocks.map((block) => block._tag)).toEqual([
			"Heading",
			"CodeBlock",
		]);
	});

	test("answers 404 PostNotFound for a draft or an unknown slug", async () => {
		const result = await withHarness(({ adminClient, publicClient, fetch }) =>
			Effect.gen(function* () {
				yield* adminClient.posts.create({ payload: draft() });

				const draftError = yield* publicClient.posts
					.bySlug({ params: { slug: "hello-world" } })
					.pipe(Effect.flip);

				const response = yield* Effect.promise(
					async () => await fetch("/api/posts/no-such-post")
				);

				return { draftError, status: response.status };
			})
		);

		expect(expectInstance(result.draftError, PostNotFound).slug).toBe(
			"hello-world"
		);
		expect(result.status).toBe(404);
	});

	test("renders a post saved before the doc column on the fly", async () => {
		const toc = await withHarness(({ adminClient, publicClient, env }) =>
			Effect.gen(function* () {
				const created = yield* adminClient.posts.create({
					payload: draft({ body: "# Old post\n" }),
				});

				yield* adminClient.posts.publish({ params: { id: created.id } });
				env.db.sqlite.run(
					"UPDATE posts SET doc = NULL, code = NULL WHERE id = ?",
					[created.id]
				);

				const post = yield* publicClient.posts.bySlug({
					params: { slug: "hello-world" },
				});

				return post.content.toc;
			})
		);

		expect(toc).toEqual([{ id: "old-post", text: "Old post", level: 1 }]);
	});

	test("lists projects and the watching diary", async () => {
		const result = await withHarness(({ publicClient }) =>
			Effect.gen(function* () {
				const projects = yield* publicClient.projects.list();
				const diary = yield* publicClient.watching.diary();

				return { projects, diary };
			})
		);

		expect(result.projects).toEqual([...testProjects]);
		expect(result.diary).toEqual(testDiary);
	});
});
