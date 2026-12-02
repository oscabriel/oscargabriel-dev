// PublicContent over fixed posts, projects and a diary: the pages' data
// without a server, for head, render and Play tests.
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";

import type { Diary } from "@/domain/diary";
import { PostNotFound } from "@/domain/post";
import type { PostSummary, PublishedPost } from "@/domain/post";
import type { Project } from "@/domain/project";
import { renderPostContent } from "@/posts/content";
import { PublicContent } from "@/queries/public-content";

function contentOf(body: string) {
	const rendered = renderPostContent(body);

	if (Result.isFailure(rendered)) {
		throw new Error(`Fixture body doesn't parse: ${rendered.failure.message}`);
	}

	return rendered.success;
}

// Two sections, the second with two subsections, and a code block.
const TOUR_BODY = [
	"An opening paragraph.",
	"",
	"## Getting Started",
	"",
	"Some setup.",
	"",
	"```ts",
	"const answer = 42;",
	"```",
	"",
	"## Going Further",
	"",
	"### First Steps",
	"",
	"Text.",
	"",
	"### Next Steps",
	"",
	"More text.",
	"",
].join("\n");

export const tourPost: PublishedPost = {
	slug: "a-tour",
	title: "A Tour",
	summary: "A tour of the thing.",
	publishedAt: new Date("2025-09-01T12:00:00.000Z"),
	updatedAt: new Date("2025-09-02T12:00:00.000Z"),
	headerImage: {
		id: 1,
		key: "images/plate.webp",
		contentType: "image/webp",
		size: 1000,
		alt: "A plate",
		createdAt: new Date("2025-09-01T00:00:00.000Z"),
	},
	headerImageCaption: "The plate's caption.",
	content: contentOf(TOUR_BODY),
};

export const notePost: PublishedPost = {
	slug: "a-note",
	title: "A Note",
	summary: "A short note.",
	publishedAt: new Date("2025-10-01T12:00:00.000Z"),
	updatedAt: new Date("2025-10-01T12:00:00.000Z"),
	headerImage: null,
	headerImageCaption: null,
	content: contentOf("Just a paragraph.\n"),
};

// Newest first, as the API lists them.
export const testPosts: readonly PublishedPost[] = [notePost, tourPost];

export const contentProjects: readonly Project[] = [
	{
		title: "A project",
		description: "Something built.",
		liveUrl: "https://example.com",
		repoOwner: "someone",
		repoName: "something",
		stats: { stars: 1, pushedAt: "2026-11-01T00:00:00Z" },
		updatedAt: new Date("2026-11-01T00:00:00Z"),
	},
];

export const contentDiary: Diary = {
	profile: "https://letterboxd.com/someone/",
	available: true,
	latestIsRecent: false,
	entries: [
		{
			id: "1",
			title: "A Film",
			year: 1994,
			rating: 4,
			rewatch: false,
			watchedOn: "2026-10-30",
			url: "https://letterboxd.com/someone/film/a-film/",
			poster: "https://example.com/poster.jpg",
		},
	],
};

function summaryOf(post: PublishedPost): PostSummary {
	return {
		slug: post.slug,
		title: post.title,
		summary: post.summary,
		publishedAt: post.publishedAt,
	};
}

// Calls are counted, so a test can tell whether a page fetched again.
export function makeTestContent() {
	const calls: string[] = [];

	const layer = Layer.succeed(
		PublicContent,
		PublicContent.of({
			listPosts: Effect.sync(() => {
				calls.push("listPosts");

				return testPosts.map(summaryOf);
			}),
			postBySlug: ({ slug }) =>
				Effect.suspend(() => {
					calls.push(`postBySlug:${slug}`);

					const post = testPosts.find((each) => each.slug === slug);

					return post === undefined
						? Effect.fail(new PostNotFound({ slug }))
						: Effect.succeed(post);
				}),
			listProjects: Effect.sync(() => {
				calls.push("listProjects");

				return contentProjects;
			}),
			diary: Effect.sync(() => {
				calls.push("diary");

				return contentDiary;
			}),
		})
	);

	return { layer, calls };
}
