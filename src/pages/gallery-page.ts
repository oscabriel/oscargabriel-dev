import * as Schema from "effect/Schema";
import { Html } from "effect/ui/html";

import { pageHead } from "@/lib/head";
import { SITE_NAME } from "@/lib/site";
import { AppRoute } from "@/routes";

const DESCRIPTION =
	"Film photographs by Oscar Gabriel, to be bound in as plates once they are scanned.";

// A section of plates not yet printed. The empty frame is the plate mark an
// intaglio leaves in the paper, 3:2 like the 35mm negative it will hold.
export const GalleryPage = Html.component({
	name: "GalleryPage",
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	head: () =>
		pageHead({
			title: `Gallery | ${SITE_NAME}`,
			description: DESCRIPTION,
			path: AppRoute.Gallery.href(),
		}),
	view: (h) =>
		h.main
			.class("px-6 py-10 md:px-12 md:pt-10 md:pb-16")
			.children(
				h.h1.class("sr-only").children("Gallery"),
				h.p
					.class("text-xs smallcaps text-ink-soft")
					.children("Film photographs"),
				h.p
					.class("mt-10 max-w-prose justified leading-relaxed text-ink-soft")
					.children(
						"The negatives are still being scanned. When they are, the photographs will be bound in here as plates, one to a leaf."
					),
				h.figure
					.class("mt-10 max-w-prose")
					.children(
						h.div
							.attr("aria-hidden", "true")
							.class("aspect-[3/2] w-full border border-rule"),
						h.figcaption
							.class("mt-3 text-sm text-ink-soft italic")
							.children(
								h.span
									.class("mr-3 text-xs smallcaps not-italic")
									.children("Plate I"),
								"To come."
							)
					)
			),
});
