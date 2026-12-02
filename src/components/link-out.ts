import type { Html } from "effect/ui/html";

import { leavesSite } from "@/lib/site";

// A link that may leave the book. When it does it opens in a new tab, and
// says so to screen readers; a link to the book's own pages stays a plain
// link (see leavesSite). Add classes and children to the builder it returns:
// `LinkOut(h, href).class(...).children(...)`. The "(opens in a new tab)"
// note goes after whatever the caller adds.
export function LinkOut<M>(h: Html.H<M>, href: string) {
	return leavesSite(href)
		? h.a
				.attrs({ href, target: "_blank", rel: "noopener noreferrer" })
				.forward((link) =>
					link.children(
						h.span.class("sr-only").children(" (opens in a new tab)")
					)
				)
		: h.a.attr("href", href);
}
