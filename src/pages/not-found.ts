import * as Schema from "effect/Schema";
import { Html } from "effect/ui/html";

import { AppRoute } from "@/routes";

// The page for an address with nothing at it, inside the book. It sets no
// head of its own, so the title is the site's name alone, as it was. The
// server answers it with a 404 (src/server/pages.ts).
export function NoSuchPage<M>(h: Html.H<M>, explanation: string) {
	return h.main
		.class("px-6 py-10 md:px-12 md:pt-15.25 md:pb-16")
		.children(
			h.h1
				.class("text-4xl leading-tight font-medium tracking-tight text-ink")
				.children("No such page"),
			h.p
				.class("mt-4 max-w-prose justified text-ink-soft")
				.children(explanation),
			h.a
				.attr("href", AppRoute.Blog.href())
				.class(
					"mt-6 inline-block text-ink underline decoration-ink-faint hover:decoration-ink"
				)
				.children("Turn to the contents →")
		);
}

export const MISSING_POST =
	"There’s no post at this address. It may have been unpublished, or the link was copied wrong.";

export const NotFoundPage = Html.component({
	name: "NotFoundPage",
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		NoSuchPage(
			h,
			"There’s nothing at this address. The link may have been copied wrong."
		),
});
