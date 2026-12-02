import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Component } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { PostArticle } from "@/components/post-article";
import { FoldedSections, groupSections } from "@/components/table-of-contents";
import { PostNotFound } from "@/domain/post";
import type { PostSummary, PublishedPost } from "@/domain/post";
import { pageHead } from "@/lib/head";
import { SITE_NAME, SITE_URL, mediaPath } from "@/lib/site";
import { MISSING_POST, NoSuchPage } from "@/pages/not-found";
import { markOpened } from "@/posts/opened";
import { GetPost, ListPosts } from "@/queries/posts";
import { AppRoute } from "@/routes";

// A failed GetPost that is a missing post rather than an unreachable API.
export function isMissingPost(
	result: AsyncResult.AsyncResult<unknown, unknown>
): boolean {
	return Option.exists(AsyncResult.error(result), Schema.is(PostNotFound));
}

// The post's head: its title and summary, its header image as the card
// when it has one, and its publication time.
export function postHead(post: PublishedPost): readonly HtmlHead.Entry[] {
	const entries: HtmlHead.Entry[] = [
		...pageHead({
			title: `${post.title} | ${SITE_NAME}`,
			ogTitle: post.title,
			description: post.summary,
			path: AppRoute.Post.href({ params: { slug: post.slug } }),
			ogType: "article",
		}),
	];

	if (post.headerImage !== null) {
		entries.push(
			// The plate is the page's largest paint; React preloaded it for the
			// TanStack site's high-priority <img>.
			HtmlHead.link({
				rel: "preload",
				as: "image",
				href: mediaPath(post.headerImage.key),
			}),
			HtmlHead.meta({
				property: "og:image",
				content: `${SITE_URL}${mediaPath(post.headerImage.key)}`,
			}),
			HtmlHead.meta({ name: "twitter:card", content: "summary_large_image" })
		);
	}

	if (post.publishedAt !== null) {
		entries.push(
			HtmlHead.meta({
				property: "article:published_time",
				content: post.publishedAt.toISOString(),
			})
		);
	}

	return entries;
}

// Leaves the record the contents page reads for its daggers. In the
// reader's browser only; a private window may refuse it, and then there is
// no mark.
const MarkPostOpened = Command.make(
	"posts/MarkPostOpened",
	{ args: { slug: Schema.String } },
	({ slug }) =>
		Effect.sync(() => {
			markOpened(slug);

			return Component.noop;
		})
);

// The phone's sections list, between the plate and the body. From md the
// leaf's thumb index shows them instead.
function PhoneSections<M>(h: Html.H<M>, post: PublishedPost) {
	if (groupSections(post.content.toc).length === 0) {
		return null;
	}

	return h.details
		.key(post.slug)
		.class("mt-10 border-y border-rule py-3 md:hidden")
		.children(
			h.summary
				.class("cursor-pointer text-xs smallcaps text-ink-soft")
				.children("In this post"),
			FoldedSections(h, { key: post.slug, props: { toc: post.content.toc } })
		);
}

// The post itself, with the phone's sections list after the plate.
function Article<M>(h: Html.H<M>, post: PublishedPost) {
	return PostArticle(h, post, PhoneSections(h, post));
}

// The turn at the foot of the page: the next post to read, and the one before.
function PostTurn<M>(
	h: Html.H<M>,
	slug: string,
	posts: readonly PostSummary[]
) {
	const index = posts.findIndex((post) => post.slug === slug);

	if (index === -1) {
		return null;
	}

	// The list is newest first, so the next thing to read is the older post.
	const next = posts[index + 1];
	const previous = posts[index - 1];

	if (next === undefined && previous === undefined) {
		return null;
	}

	return h.nav
		.attr("aria-label", "Other posts")
		.class("mt-16 flex max-w-prose flex-col gap-3 border-t border-rule pt-6")
		.children(
			next !== undefined &&
				h.a
					.attr("href", AppRoute.Post.href({ params: { slug: next.slug } }))
					.class("text-ink no-underline hover:underline")
					.children(
						h.span
							.class("text-xs smallcaps text-ink-soft")
							.children("Turn to "),
						`${next.title} →`
					),
			previous !== undefined &&
				h.a
					.attr("href", AppRoute.Post.href({ params: { slug: previous.slug } }))
					.class("text-ink-soft no-underline hover:text-ink hover:underline")
					.children(
						h.span.class("text-xs smallcaps").children("Turn back to "),
						previous.title
					)
		);
}

// The pages pad so their title baselines meet the name's on the leaf,
// 6.5rem down. A title's baseline falls 2.7rem below its padding; this one
// is a size larger and falls 3.375rem, so it pads a little less.
const MAIN_CLASS = "px-6 py-10 md:px-12 md:pt-12.5 md:pb-16";

// A post, rendered from the document parsed when it was saved. A slug no
// published post has renders "No such page", and the server answers it with
// a 404 (the root reads the same query).
export const PostPageNoDeps = Html.component({
	name: "PostPage",
	props: Schema.Struct({ slug: Schema.String }),
	model: Schema.Struct({}),
	message: Schema.Never,
	queries: {
		post: { query: GetPost, args: ({ props }) => ({ slug: props.slug }) },
		// For the turn at the foot; the contents page shares the entry.
		posts: { query: ListPosts, args: () => ({}) },
	},
}).make({
	init: ($) => $.set({}).run(MarkPostOpened.make({ slug: $.props.slug })),
	update: ($) => $.model,
	head: ({ queries }) =>
		AsyncResult.isSuccess(queries.post) ? postHead(queries.post.value) : [],
	view: (h) =>
		AsyncResult.match(h.queries.post, {
			onInitial: () => h.main.class(MAIN_CLASS),
			onFailure: (failure) =>
				isMissingPost(failure)
					? NoSuchPage(h, MISSING_POST)
					: h.main
							.class(MAIN_CLASS)
							.children(
								h.p
									.class("text-ink-soft")
									.children("This post couldn’t be loaded.")
							),
			onSuccess: ({ value: post }) =>
				h.main
					.class(MAIN_CLASS)
					.children(
						Article(h, post),
						AsyncResult.isSuccess(h.queries.posts)
							? PostTurn(h, post.slug, h.queries.posts.value)
							: null
					),
		}),
});

export const PostPage = PostPageNoDeps.pipe(
	Component.provide(Layer.mergeAll(GetPost.layer, ListPosts.layer))
);
