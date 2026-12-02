import { describe, expect, test } from "bun:test";

import * as Effect from "effect/Effect";

import { draft } from "../support/posts";
import { withHarness } from "../support/server";
import type { Harness } from "../support/server";

const BODY = [
	"Opening words, with [a link out](https://example.com) and [one in](/cv).",
	"",
	"## Setup",
	"",
	"```ts",
	"const a = 1;",
	"```",
	"",
	"### Details",
	"",
	"More.",
	"",
].join("\n");

// A page as the server sends it, after a published post is saved.
function requestPage(path: string) {
	return ({ adminClient, fetch }: Harness) =>
		Effect.gen(function* () {
			const created = yield* adminClient.posts.create({
				payload: draft({ body: BODY }),
			});

			yield* adminClient.posts.publish({ params: { id: created.id } });

			const response = yield* Effect.promise(async () => await fetch(path));
			const html = yield* Effect.promise(async () => await response.text());

			return {
				status: response.status,
				location: response.headers.get("location"),
				html,
			};
		});
}

describe("page routes", () => {
	test("render a published post from its stored document", async () => {
		const page = await withHarness(requestPage("/blog/hello-world"));

		expect(page.status).toBe(200);
		expect(page.html).toMatch(
			/<title[^>]*>Hello world \| Oscar Gabriel<\/title>/u
		);
		// Heading ids from the stored table of contents, each with its
		// self-link.
		expect(page.html).toMatch(/<h2 id="setup">Setup<a [^>]*href="#setup"/u);
		expect(page.html).toMatch(/<h3 id="details">Details<a /u);
		// Code from the stored Twinkleplop tokens.
		expect(page.html).toContain('class="twinkleplop language-ts"');
		expect(page.html).toMatch(/<span class="tok keyword">const<\/span>/u);
		// Links out open a new tab; links within the site don't.
		expect(page.html).toContain(
			'<a target="_blank" rel="noopener noreferrer" href="https://example.com">'
		);
		expect(page.html).toContain('<a href="/cv">one in</a>');
		// The leaf's thumb index lists the sections.
		expect(page.html).toContain("In this post");
		expect(page.html).toContain('href="#details"');
	});

	test("answer a slug no post has with a 404 page", async () => {
		const page = await withHarness(requestPage("/blog/no-such-post"));

		expect(page.status).toBe(404);
		expect(page.html).toContain("No such page");
		expect(page.html).toContain("There’s no post at this address.");
	});

	test("answer an address with no page with a 404", async () => {
		const page = await withHarness(requestPage("/no/such/page"));

		expect(page.status).toBe(404);
		expect(page.html).toContain("No such page");
	});

	test("list the published posts without the reader's daggers", async () => {
		const page = await withHarness(requestPage("/blog"));

		expect(page.status).toBe(200);
		expect(page.html).toContain('href="/blog/hello-world"');
		// What the reader has opened lives in their browser only.
		expect(page.html).not.toContain("†");
	});

	test("move a trailing slash to the canonical address", async () => {
		const page = await withHarness(requestPage("/projects/"));

		expect(page.status).toBe(301);
		expect(page.location).toBe("/projects");
	});
});
