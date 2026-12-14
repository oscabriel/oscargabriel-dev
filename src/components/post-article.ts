import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { PostBody } from "@/components/post-body";
import type { MediaFile } from "@/domain/media";
import type { PostContent } from "@/domain/post";
import { mediaPath } from "@/lib/site";
import { formatPublishedAt } from "@/posts/date";

// What an article shows: a published post, or the admin's draft.
export interface ArticleContent {
	readonly title: string;
	readonly publishedAt: Date | null;
	readonly headerImage: MediaFile | null;
	readonly headerImageCaption: string | null;
	readonly content: PostContent;
}

// The header plate: the post's image, numbered as the first plate of the
// book's sequence, with its caption.
function Plate<M>(h: Html.H<M>, article: ArticleContent) {
	if (article.headerImage === null) {
		return null;
	}

	return h.figure.class("mt-10").children(
		h.img
			.attrs({
				src: mediaPath(article.headerImage.key),
				alt: article.headerImage.alt ?? "",
				fetchpriority: "high",
			})
			.class("aspect-video w-full object-cover"),
		h.figcaption
			.class("mt-3 flex items-baseline gap-4 text-xs")
			.children(
				h.span
					.class("shrink-0 smallcaps whitespace-nowrap text-ink-soft")
					.children("Plate I"),
				article.headerImageCaption !== null &&
					h.span
						.class("text-ink-soft italic")
						.children(article.headerImageCaption)
			)
	);
}

// The post itself: its header, plate and body. Shared by the post page and
// the admin's preview, so the preview can't drift from what readers see.
// `afterHeader` goes between the plate and the body; the post page puts the
// phone's sections list there.
export function PostArticle<M>(
	h: Html.H<M>,
	article: ArticleContent,
	afterHeader: View.Content<M> | null
) {
	return h.article.class("max-w-prose").children(
		h.header.children(
			// Justifying a short line can leave huge gaps between words on phones.
			h.h1
				.class(
					"text-4xl leading-tight font-medium tracking-tight text-balance text-ink md:text-5xl"
				)
				.children(article.title),
			article.publishedAt !== null &&
				h.time
					.attr("datetime", article.publishedAt.toISOString())
					.class("mt-4 block text-xs smallcaps text-ink-soft")
					.children(formatPublishedAt(article.publishedAt))
		),
		Plate(h, article),
		afterHeader,
		PostBody(h, article.content)
	);
}
