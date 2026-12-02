/// <reference types="effect/ui/html/HtmlServerViteDocument" />
// The Worker's server entry. HtmlServerVite builds it, Alchemy's
// Website.EffectUI wraps it in a Worker (`fetch` calls its handler), and the
// build imports it in Node to prerender `prerender`. Nothing here may import
// `cloudflare:workers` at load: bindings are read per request (src/env.ts).
import * as Layer from "effect/Layer";
import { document } from "virtual:effect/ui/document";

import { PRERENDERED_PATHS } from "@/routes";
import { PageRoutes } from "@/server/pages";
import { ServerRoutes } from "@/server/routes";

// /api/*, /api/admin/*, GET /media/* and /ingest/* first (src/server/routes.ts),
// then every other GET as a page.
export default Layer.mergeAll(ServerRoutes, PageRoutes(document));

if (PRERENDERED_PATHS.length === 0) {
	throw new Error(
		"No pages to prerender; refusing to build a site without its home page."
	);
}

// Written to static HTML at build time and served as files: home, CV,
// gallery and the 404 page. The blog, posts, projects and watching render
// per request, since publishing and the GitHub and Letterboxd caches change
// them at runtime.
export const prerender: readonly string[] = PRERENDERED_PATHS;
