import * as Result from "effect/Result";
import type { Html } from "effect/ui/html";

import { PostArticle } from "@/components/post-article";
import type { MediaFile } from "@/domain/media";
import type { PostContent, UnsupportedMarkdown } from "@/domain/post";
import { renderPostContent } from "@/posts/content";

// The editor's preview: the body parsed and rendered the way a save does,
// drawn with the post page's own article so the two can't drift. It renders
// what the editor last held still for a moment (post-editor.ts), and the
// editor draws it through `h.lazy`, so a keystroke that changes nothing it
// shows doesn't render it again.

// The last body parsed. A title or caption edit renders the preview again
// with the same body, which shouldn't parse it again.
let lastRender:
	| {
			readonly body: string;
			readonly result: Result.Result<PostContent, UnsupportedMarkdown>;
	  }
	| undefined;

function render(body: string): Result.Result<PostContent, UnsupportedMarkdown> {
	if (lastRender?.body !== body) {
		lastRender = { body, result: renderPostContent(body) };
	}

	return lastRender.result;
}

// `h.lazy` keeps one entry per first argument, so the editor passes the same
// `slot` every time and the entry is replaced, not added to.
export function PostPreview<M>(
	h: Html.H<M>,
	_slot: "preview",
	title: string,
	body: string,
	publishedAt: Date | null,
	headerImage: MediaFile | null,
	headerImageCaption: string | null
) {
	const rendered = render(body);
	const shownTitle = title.trim() === "" ? "Untitled" : title;

	if (Result.isFailure(rendered)) {
		const { line, message } = rendered.failure;

		return h.div
			.class("max-w-prose")
			.children(
				h.h1
					.class("text-4xl leading-tight font-medium tracking-tight text-ink")
					.children(shownTitle),
				h.p
					.attr("role", "alert")
					.class(
						"mt-6 border border-destructive/40 bg-destructive/10 px-3 py-2 font-ui text-xs text-destructive"
					)
					.children(
						`The preview stops at line ${line}: ${message}. Saving fails until it’s fixed.`
					)
			);
	}

	return PostArticle(
		h,
		{
			title: shownTitle,
			publishedAt,
			headerImage,
			headerImageCaption,
			content: rendered.success,
		},
		null
	);
}
