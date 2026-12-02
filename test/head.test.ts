import { describe, expect, test } from "bun:test";

import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Order from "effect/Order";
import { Router } from "effect/ui";
import { HtmlServer } from "effect/ui/html";

import { App } from "@/app";
import { AppRoute } from "@/routes";
import { NoHttpClient } from "@/server/pages";

import { makeTestContent } from "./support/content";

// Each public page's head as the server renders it, against the TanStack
// site's (captured before the rewrite). The site-wide tags come first; each
// page adds its own.

const SITE = "https://oscargabriel.dev";
const CARD = `${SITE}/og.png`;

async function renderHead(url: string): Promise<string> {
	return await HtmlServer.renderToHtml(App, Router.props(AppRoute)).pipe(
		Effect.map((rendered) => rendered.head),
		Effect.provide([
			Router.static({ routes: AppRoute, url }),
			makeTestContent().layer,
			NoHttpClient,
		]),
		Effect.runPromise
	);
}

type Tag = readonly [string, string];

const byKey = Order.mapInput(Order.String, ([key]: Tag) => key);

function sorted(tags: readonly Tag[]): Tag[] {
	return Arr.sort(tags, byKey);
}

const TAG =
	/<title[^>]*>(?<title>[^<]*)<\/title>|<(?<element>meta|link) (?<rest>[^>]*)>/gu;

const ATTRIBUTE = /(?<name>[\w:-]+)="(?<value>[^"]*)"/gu;

// The title, every meta by name or property, and each link, as
// [key, value] pairs in order.
function tagsOf(head: string): Tag[] {
	const tags: Tag[] = [];

	for (const { groups = {} } of head.matchAll(TAG)) {
		const { title, element, rest = "" } = groups;

		if (title !== undefined) {
			tags.push(["title", unescape(title)]);
			continue;
		}

		const attributes = new Map(
			[...rest.matchAll(ATTRIBUTE)].map(
				({ groups: attribute = {} }) =>
					[attribute.name ?? "", unescape(attribute.value ?? "")] as const
			)
		);

		if (element === "meta") {
			const key = attributes.get("name") ?? attributes.get("property") ?? "";

			tags.push([key, attributes.get("content") ?? ""]);
		} else {
			tags.push([
				`link ${attributes.get("rel")}`,
				attributes.get("href") ?? "",
			]);
		}
	}

	return sorted(tags);
}

function unescape(text: string): string {
	return text
		.replaceAll("&quot;", '"')
		.replaceAll("&lt;", "<")
		.replaceAll("&gt;", ">")
		.replaceAll("&#39;", "'")
		.replaceAll("&amp;", "&");
}

function pageTags(options: {
	readonly title: string;
	readonly ogTitle?: string;
	readonly description: string;
	readonly path: string;
	readonly ogType?: string;
}): Tag[] {
	const url = `${SITE}${options.path === "/" ? "" : options.path}`;

	const tags: Tag[] = [
		["title", options.title],
		["description", options.description],
		["og:title", options.ogTitle ?? options.title],
		["og:description", options.description],
		["og:url", url],
		["og:image", CARD],
		["twitter:card", "summary_large_image"],
		["link canonical", url],
	];

	if (options.ogType !== undefined) {
		tags.push(["og:type", options.ogType]);
	}

	return sorted(tags);
}

describe("each page's head", () => {
	test("home", async () => {
		expect(tagsOf(await renderHead("/"))).toEqual(
			pageTags({
				title: "Oscar Gabriel",
				description:
					"Oscar Gabriel writes long, technical posts about building for the web, and keeps a list of the things he has built.",
				path: "/",
				ogType: "website",
			})
		);
	});

	test("writing", async () => {
		expect(tagsOf(await renderHead("/blog"))).toEqual(
			pageTags({
				title: "Writing | Oscar Gabriel",
				description:
					"Latest articles and updates from Oscar Gabriel on web development, AI-assisted coding, and technology insights.",
				path: "/blog",
				ogType: "website",
			})
		);
	});

	test("projects", async () => {
		expect(tagsOf(await renderHead("/projects"))).toEqual(
			pageTags({
				title: "Projects | Oscar Gabriel",
				description:
					"Things Oscar Gabriel has built, each linked to its source.",
				path: "/projects",
			})
		);
	});

	test("cv", async () => {
		expect(tagsOf(await renderHead("/cv"))).toEqual(
			pageTags({
				title: "CV | Oscar Gabriel",
				description:
					"Oscar Gabriel’s curriculum vitae: experience in operations, analysis and tooling, from a trading card warehouse to a coffee roastery’s packaging line, and education.",
				path: "/cv",
			})
		);
	});

	test("gallery", async () => {
		expect(tagsOf(await renderHead("/gallery"))).toEqual(
			pageTags({
				title: "Gallery | Oscar Gabriel",
				description:
					"Film photographs by Oscar Gabriel, to be bound in as plates once they are scanned.",
				path: "/gallery",
			})
		);
	});

	test("watching preloads the lead's poster", async () => {
		const expected: Tag[] = [
			...pageTags({
				title: "Watching | Oscar Gabriel",
				description:
					"The films Oscar Gabriel has watched lately, with his ratings, from his Letterboxd diary.",
				path: "/watching",
			}),
			["link preload", "https://example.com/poster.jpg"],
		];

		expect(tagsOf(await renderHead("/watching"))).toEqual(sorted(expected));
	});

	test("a post with a plate shares it as the card and preloads it", async () => {
		const tags = tagsOf(await renderHead("/blog/a-tour"));
		const plate = `${SITE}/media/images/plate.webp`;

		const expected: Tag[] = [
			...pageTags({
				title: "A Tour | Oscar Gabriel",
				ogTitle: "A Tour",
				description: "A tour of the thing.",
				path: "/blog/a-tour",
				ogType: "article",
			}).filter(([key]) => key !== "og:image"),
			["og:image", plate],
			["article:published_time", "2025-09-01T12:00:00.000Z"],
			["link preload", "/media/images/plate.webp"],
		];

		expect(tags).toEqual(sorted(expected));
	});

	test("a post without a plate keeps the site's card", async () => {
		const tags = tagsOf(await renderHead("/blog/a-note"));

		expect(tags).toContainEqual(["og:image", CARD]);
		expect(tags).toContainEqual(["title", "A Note | Oscar Gabriel"]);
		expect(tags.some(([key]) => key === "link preload")).toBe(false);
	});

	test("a missing post and an unknown address keep only the site's tags", async () => {
		const siteOnly: Tag[] = [
			["og:image", CARD],
			["title", "Oscar Gabriel"],
			["twitter:card", "summary_large_image"],
		];

		expect(tagsOf(await renderHead("/blog/no-such-post"))).toEqual(siteOnly);
		expect(tagsOf(await renderHead("/no/such/page"))).toEqual(siteOnly);
	});
});
