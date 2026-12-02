import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { DropCapO } from "@/components/drop-cap";
import { HoverHand } from "@/components/hover-hand";
import { GITHUB_URL, LINKEDIN_URL, SITE_NAME, TWITTER_URL } from "@/lib/site";
import { AppRoute } from "@/routes";
import { ThemeToggle } from "@/theme/theme-toggle";

// The work first, then the record. /gallery and /watching still resolve but
// stay out of the index until they're ready to be found.
const CONTENTS = [
	{ href: AppRoute.Blog.href(), label: "Writing" },
	{ href: AppRoute.Projects.href(), label: "Projects" },
	{ href: AppRoute.Cv.href(), label: "CV" },
] as const;

const ELSEWHERE = [
	{ href: GITHUB_URL, label: "GitHub" },
	{ href: LINKEDIN_URL, label: "LinkedIn" },
	{ href: TWITTER_URL, label: "Twitter" },
] as const;

// The groups stack as the index, with a gap between the two: down the leaf's
// edge from md, and under the intro on the phone's home page.
// The tabs run the full width of the leaf's scrolling column, which would
// clip the focus ring's usual outset; theirs is drawn inside instead.
const TAB_CLASS =
	"group relative flex items-baseline py-1.5 pr-5 pl-6 smallcaps text-sm text-ink focus-visible:-outline-offset-2";

// At rest a tab's label lines up with the name. The current one steps right
// as the manicule slides in to point at it; both move by transform alone, so
// nothing around them reflows. A hovered tab nudges right too, except the
// current one, which holds its place clear of the hand.
const TAB_LABEL_CLASS =
	"transition-transform duration-200 ease-out group-aria-[current=page]:translate-x-6 motion-reduce:transition-none md:group-hover:translate-x-1 md:group-hover:group-aria-[current=page]:translate-x-6";

// The hairline down the leaf's fore-edge. At / the right leaf is blank and
// there is no fold to mark, so it is drawn only beside a page, and fades in
// and out with the page turn's timing.
const FORE_EDGE_CLASS =
	"md:before:absolute md:before:inset-y-0 md:before:right-0 md:before:w-px md:before:bg-rule md:before:transition-opacity md:before:duration-360 md:before:ease-turn motion-reduce:before:transition-none";

// The ornamental O is the name's initial: the block stands on the text's
// baseline, as a printed initial does, with the rest of the name in roman
// beside it. It is the stippled field that stands on the line, not the thin
// outer rule (see .initial-on-field in styles.css).
const NAME_AFTER_INITIAL = SITE_NAME.slice(1);

// A tab is current on its own page and on the pages under it, as the post
// pages are under Writing. Home is current only at /.
export function isCurrentHref(currentPath: string, href: string): boolean {
	if (href === "/") {
		return currentPath === "/";
	}

	return currentPath === href || currentPath.startsWith(`${href}/`);
}

function Manicule<M>(h: Html.H<M>) {
	return h.span
		.attr("aria-hidden", "true")
		.class(
			"absolute -translate-x-2 opacity-0 transition duration-200 ease-out group-aria-[current=page]:translate-x-0 group-aria-[current=page]:opacity-100 motion-reduce:transition-none"
		)
		.children("☞");
}

function ContentsTab<M>(
	h: Html.H<M>,
	tab: (typeof CONTENTS)[number],
	currentPath: string
) {
	return h.a
		.attrs({
			href: tab.href,
			"aria-current": isCurrentHref(currentPath, tab.href) ? "page" : undefined,
		})
		.class(TAB_CLASS)
		.children(Manicule(h), h.span.class(TAB_LABEL_CLASS).children(tab.label));
}

// Links out never take the manicule at rest: the reader is leaving the book.
// A hand points them on their way under the pointer instead.
function ElsewhereTab<M>(h: Html.H<M>, tab: (typeof ELSEWHERE)[number]) {
	return h.a
		.attrs({ href: tab.href, target: "_blank", rel: "noopener noreferrer" })
		.class(TAB_CLASS)
		.children(
			h.span
				.class(TAB_LABEL_CLASS)
				.children(
					tab.label,
					HoverHand(h),
					h.span.class("sr-only").children(" (opens in a new tab)")
				)
		);
}

// The whole block is the way home; it rests in ink and softens under the
// pointer.
function Wordmark<M>(h: Html.H<M>, currentPath: string) {
	return h.p.class("text-wordmark md:text-wordmark-lg").children(
		h.a
			.attrs({
				href: AppRoute.Home.href(),
				"aria-label": `${SITE_NAME}, home`,
				"aria-current": isCurrentHref(currentPath, "/") ? "page" : undefined,
			})
			.class(
				"inline-flex items-baseline gap-1 text-ink transition-colors duration-200 hover:text-ink-soft focus-visible:text-ink-soft"
			)
			.children(
				DropCapO(h, "initial-on-field h-10 w-auto shrink-0 md:h-16"),
				h.span
					.attr("aria-hidden", "true")
					.class("font-medium")
					.children(NAME_AFTER_INITIAL)
			)
	);
}

// Who is writing.
function Introduction<M>(h: Html.H<M>, className: string) {
	return h.div
		.class(className)
		.children(
			h.p
				.class("justified text-sm leading-relaxed text-ink")
				.children(
					"Full-stack engineer learning in public. Drawn to software with clear interfaces, a human point of view, and a malleable heart. Constantly testing the limits of coding agents. Currently based in Portland, OR."
				),
			h.p
				.class("mt-3 text-sm leading-relaxed text-ink")
				.children("Looking for my next role.")
		);
}

// From md the whole leaf stands beside every page. On phones it stands above
// the page, and only the home page shows all of it: elsewhere it shrinks to
// the name, which leads back home to the index.
//
// `sections` is the open post's thumb index (ThumbIndex, which the root
// passes while a post is open); it shows from md only.
export function Leaf<M, C extends View.Children<M>>(
	h: Html.H<M>,
	options: { readonly route: AppRoute; readonly sections: C }
) {
	const currentPath = AppRoute.printPath(options.route);
	const atHome = AppRoute.guards.Home(options.route);
	const phoneShown = atHome ? "block" : "hidden md:block";

	return h.aside
		.class(
			"relative book-leaf md:sticky md:top-0 md:h-dvh",
			FORE_EDGE_CLASS,
			atHome && "md:before:opacity-0"
		)
		.children(
			h.div.class("flex flex-col md:h-full md:overflow-y-auto").children(
				// From md the name's baseline lands 6.5rem down: 2.5rem of
				// padding and the 4rem cap, whose foot is the baseline. The
				// pages pad their titles to meet it (see each page's <main>).
				h.div
					.class("px-6 py-4 md:pt-10 md:pb-6")
					.children(
						Wordmark(h, currentPath),
						Introduction(h, `mt-5 ${phoneShown}`)
					),
				h.nav
					.attr("aria-label", "Site")
					.class("mt-4 md:mt-2", phoneShown)
					.children(
						h.ul
							.attr("aria-label", "Contents")
							.children(
								CONTENTS.map((tab) =>
									h.li.key(tab.href).children(ContentsTab(h, tab, currentPath))
								)
							),
						h.ul
							.attr("aria-label", "Elsewhere")
							.class("mt-4 md:mt-6")
							.children(
								ELSEWHERE.map((tab) =>
									h.li.key(tab.href).children(ElsewhereTab(h, tab))
								)
							)
					),
				h.div.class("hidden md:block").children(options.sections),
				// The sun and moon stand at the leaf's foot from md, and in the
				// screen's corner on phones.
				h.div
					.class(
						"fixed right-6 bottom-6 md:static md:mt-auto md:px-6 md:pt-6 md:pb-6",
						phoneShown
					)
					.children(ThemeToggle(h, {}))
			)
		);
}
