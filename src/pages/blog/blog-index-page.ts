import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { PostSummary } from "@/domain/post";
import { pageHead } from "@/lib/head";
import { SITE_NAME } from "@/lib/site";
import { formatContentsDate } from "@/posts/date";
import { openedSlugs } from "@/posts/opened";
import { ListPosts } from "@/queries/posts";
import { AppRoute } from "@/routes";

const DESCRIPTION =
	"Latest articles and updates from Oscar Gabriel on web development, AI-assisted coding, and technology insights.";

const TITLE = `Writing | ${SITE_NAME}`;

export const BlogIndexPageMessage = UiSchema.TaggedEnum({
	CompletedReadOpenedPosts: { slugs: Schema.Array(Schema.String) },
});

export type BlogIndexPageMessage = typeof BlogIndexPageMessage.Type;

// The posts this reader has opened, from their own browser. A Command, so
// it never runs on the server: the server's page and the hydrated one agree,
// and the daggers appear once the page is live.
export const ReadOpenedPosts = Command.make("posts/ReadOpenedPosts", {}, () =>
	Effect.sync(() =>
		BlogIndexPageMessage.CompletedReadOpenedPosts({ slugs: openedSlugs() })
	)
);

// A dagger after a post the reader has opened before. CSS :visited can't add
// a mark, so this reads the record the post page leaves behind.
function VisitedMark<M>(h: Html.H<M>) {
	return h.span
		.attrs({ title: "You’ve opened this post before" })
		.class("-ml-2 shrink-0 text-ink-soft")
		.children("†");
}

function ContentsLine<M>(
	h: Html.H<M>,
	post: PostSummary,
	opened: readonly string[]
) {
	return h.li
		.key(post.slug)
		.class("flex items-end gap-3 py-1.5 md:items-baseline")
		.children(
			h.a
				.attr("href", AppRoute.Post.href({ params: { slug: post.slug } }))
				.class(
					"min-w-0 text-lg leading-snug text-ink no-underline hover:underline md:truncate md:text-xl"
				)
				.children(post.title),
			opened.includes(post.slug) && VisitedMark(h),
			h.span
				.attr("aria-hidden", "true")
				.class("mb-1 min-w-6 flex-1 border-b border-dotted border-ink-faint"),
			post.publishedAt !== null &&
				h.time
					.attr("datetime", post.publishedAt.toISOString())
					.class("shrink-0 text-xs smallcaps text-ink-soft")
					.children(formatContentsDate(post.publishedAt))
		);
}

// The contents page, set like a book's: one line per post, the title, a dotted
// leader, and its date. On phones a long title wraps and the leader runs from
// its last line, as a printed contents page turns a long entry.
export const BlogIndexPageNoDeps = Html.component({
	name: "BlogIndexPage",
	model: Schema.Struct({ opened: Schema.Array(Schema.String) }),
	message: BlogIndexPageMessage,
	queries: { posts: { query: ListPosts, args: () => ({}) } },
	// What the reader has opened is read again from their browser.
	restore: false,
}).make({
	init: ($) => $.set({ opened: [] }).run(ReadOpenedPosts.make()),
	update: {
		CompletedReadOpenedPosts: ($, { slugs }) => $.evolve({ opened: slugs }),
	},
	head: () =>
		pageHead({
			title: TITLE,
			description: DESCRIPTION,
			path: AppRoute.Blog.href(),
			ogType: "website",
		}),
	view: (h, model) =>
		h.main.class("px-6 py-10 md:px-12 md:pt-10 md:pb-16").children(
			h.h1.class("sr-only").children("Writing"),
			AsyncResult.match(h.queries.posts, {
				onInitial: () => null,
				onFailure: () =>
					h.p
						.class("text-ink-soft")
						.children("The contents couldn’t be loaded."),
				onSuccess: ({ value: posts }) =>
					posts.length === 0
						? h.p.class("text-ink-soft").children("Nothing published yet.")
						: h.ol
								.class("max-w-3xl")
								.children(
									posts.map((post) => ContentsLine(h, post, model.opened))
								),
			})
		),
});

export const BlogIndexPage = BlogIndexPageNoDeps.pipe(
	Component.provide(ListPosts.layer)
);
