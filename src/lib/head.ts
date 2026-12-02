import { Head } from "effect/ui";
import { HtmlHead } from "effect/ui/html";

import { SITE_NAME, SITE_URL } from "@/lib/site";

// The document head of every page, as components' `head` entries. Entries
// with one identity merge, and the deeper component wins: a post with a
// header image replaces the site's card image (see HtmlHead.identity).
//
// These reproduce the tags the TanStack site emitted for each route
// (charset and viewport are in index.html, which is the shell).

// The site's own head, from the root: the language, the title a page that
// sets none keeps (the 404 pages), and the card for every page that has no
// image of its own.
export function siteHead(): readonly HtmlHead.Entry[] {
	return [
		HtmlHead.lang("en"),
		Head.title(SITE_NAME),
		HtmlHead.meta({ property: "og:image", content: `${SITE_URL}/og.png` }),
		HtmlHead.meta({ name: "twitter:card", content: "summary_large_image" }),
	];
}

// The absolute URL of a path on the production domain, which canonical and
// Open Graph URLs always name whichever host served the page. Home is the
// bare origin, as it was.
export function siteUrl(path: string): string {
	return path === "/" ? SITE_URL : `${SITE_URL}${path}`;
}

interface PageHeadOptions {
	// The document title, in full ("Writing | Oscar Gabriel").
	readonly title: string;
	readonly description: string;
	// The page's path, for og:url and the canonical link.
	readonly path: string;
	// Only some pages declared og:type; the rest left it out.
	readonly ogType?: "website" | "article" | undefined;
	// og:title when it differs from the title (a post's has no site suffix).
	readonly ogTitle?: string | undefined;
}

// A page's title, description, Open Graph tags and canonical link.
export function pageHead(options: PageHeadOptions): readonly HtmlHead.Entry[] {
	const url = siteUrl(options.path);

	const entries: HtmlHead.Entry[] = [
		Head.title(options.title),
		HtmlHead.meta({ name: "description", content: options.description }),
		HtmlHead.meta({
			property: "og:title",
			content: options.ogTitle ?? options.title,
		}),
		HtmlHead.meta({
			property: "og:description",
			content: options.description,
		}),
		HtmlHead.meta({ property: "og:url", content: url }),
		HtmlHead.link({ rel: "canonical", href: url }),
	];

	if (options.ogType !== undefined) {
		entries.push(
			HtmlHead.meta({ property: "og:type", content: options.ogType })
		);
	}

	return entries;
}

// The admin's pages stay out of search results.
export function adminHead(title: string): readonly HtmlHead.Entry[] {
	return [
		Head.title(`${title} | ${SITE_NAME}`),
		HtmlHead.meta({ name: "robots", content: "noindex" }),
	];
}
