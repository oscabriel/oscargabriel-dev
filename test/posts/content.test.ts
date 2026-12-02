import { describe, expect, test } from "bun:test";

import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { PostContent, UnsupportedMarkdown } from "@/domain/post";
import type { HighlightedCode } from "@/domain/post";
import { renderPostContent } from "@/posts/content";
import { renderPost } from "@/posts/render";

import { expectInstance } from "../support/expect";
import { draft } from "../support/posts";
import { withHarness } from "../support/server";

const BODY = `Intro paragraph.

## Getting started

\`\`\`ts
const greeting: string = "hi";
// done
\`\`\`

## Getting started

### The \`render\` step, with [a link](https://example.com)

- A list item with code:

  \`\`\`bash
  bun run posts list
  \`\`\`

\`\`\`
plain text, no fence language
\`\`\`

\`\`\`cobol
DISPLAY 'HELLO'.
\`\`\`

## What's next? *Soon*
`;

interface StoredColumns {
	readonly doc: string | null;
	readonly code: string | null;
	readonly html: string;
}

const PostContentJson = Schema.fromJsonString(PostContent);

function lineText(block: HighlightedCode) {
	return block.lines
		.map((line) => line.map(([text]) => text).join(""))
		.join("\n");
}

describe("render on save", () => {
	test("stores the document, the highlighted code and the headings", async () => {
		const result = await withHarness(({ adminClient, publicClient, env }) =>
			Effect.gen(function* () {
				const created = yield* adminClient.posts.create({
					payload: draft({ body: BODY }),
				});

				yield* adminClient.posts.publish({ params: { id: created.id } });

				const row = env.db.sqlite
					.query<StoredColumns, [number]>(
						"SELECT doc, code, html FROM posts WHERE id = ?"
					)
					.get(created.id);

				const post = yield* publicClient.posts.bySlug({
					params: { slug: created.slug },
				});

				return { row, post };
			})
		);

		// Stored as JSON, beside the old site's HTML (kept for a rollback).
		expect(result.row?.doc).toBeString();
		expect(result.row?.code).toBeString();
		expect(result.row?.html).toContain("<h2");

		const { content } = result.post;

		expect(content.toc).toEqual([
			{ id: "getting-started", text: "Getting started", level: 2 },
			{ id: "getting-started-1", text: "Getting started", level: 2 },
			{
				id: "the-render-step-with-a-link",
				text: "The render step, with a link",
				level: 3,
			},
			{ id: "whats-next-soon", text: "What's next? Soon", level: 2 },
		]);

		// One entry per code block, in document order, nested ones included.
		expect(content.code.map((block) => block.language)).toEqual([
			"typescript",
			"bash",
			null,
			null,
		]);
		expect(content.code.map(lineText)).toEqual([
			'const greeting: string = "hi";\n// done',
			"bun run posts list",
			"plain text, no fence language",
			"DISPLAY 'HELLO'.",
		]);

		const [typescript] = content.code;

		const types = new Set(typescript?.lines.flat().map(([, type]) => type));

		expect(types.has("keyword")).toBe(true);
		expect(types.has("string")).toBe(true);
		expect(types.has("comment")).toBe(true);
	});

	test("renders from the body when the stored document no longer decodes", async () => {
		const result = await withHarness(({ adminClient, publicClient, env }) =>
			Effect.gen(function* () {
				const created = yield* adminClient.posts.create({
					payload: draft({ body: BODY }),
				});

				yield* adminClient.posts.publish({ params: { id: created.id } });

				// The shape the pre-4.2 Effect UI stored: list items without
				// `checked`.
				const stale = env.db.sqlite
					.query<{ changes: number }, [number]>(
						`UPDATE posts SET doc = replace(doc, '"checked":null,', '') WHERE id = ? RETURNING 1 AS changes`
					)
					.get(created.id);

				const doc = env.db.sqlite
					.query<{ doc: string }, [number]>(
						"SELECT doc FROM posts WHERE id = ?"
					)
					.get(created.id)?.doc;

				const post = yield* publicClient.posts.bySlug({
					params: { slug: created.slug },
				});

				return { stale, doc, post };
			})
		);

		expect(result.stale).not.toBeNull();
		expect(result.doc).toContain('"_tag":"ListItem"');
		expect(result.doc).not.toContain('"checked"');
		expect(result.post.content.toc.length).toBe(4);
		expect(result.post.content.code.length).toBe(4);
	});

	test("gives headings the ids the old renderer gave them", () => {
		const rendered = renderPostContent(BODY);

		expect(Result.isSuccess(rendered)).toBe(true);

		if (Result.isSuccess(rendered)) {
			expect(rendered.success.toc).toEqual(renderPost(BODY).toc);
		}
	});

	test("round-trips through the stored JSON", () => {
		const rendered = renderPostContent(BODY);

		if (Result.isFailure(rendered)) {
			throw new Error("BODY should parse");
		}

		const json = Schema.encodeSync(PostContentJson)(rendered.success);
		const decoded = Schema.decodeSync(PostContentJson)(json);

		expect(decoded.toc).toEqual(rendered.success.toc);
		expect(decoded.code).toEqual(rendered.success.code);
		expect(decoded.doc.blocks.length).toBe(rendered.success.doc.blocks.length);
	});

	test("says which line the parser rejects", () => {
		const rendered = renderPostContent(
			"Fine.\n\nAlso fine.\n\n<aside>no</aside>\n"
		);

		expect(Result.isFailure(rendered)).toBe(true);

		if (Result.isFailure(rendered)) {
			expect(expectInstance(rendered.failure, UnsupportedMarkdown).line).toBe(
				5
			);
		}
	});
});
