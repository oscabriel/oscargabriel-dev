import * as Schema from "effect/Schema";
import { Html } from "effect/ui/html";

import { pageHead } from "@/lib/head";
import { SITE_NAME } from "@/lib/site";
import { AppRoute } from "@/routes";

const DESCRIPTION =
	"Oscar Gabriel writes long, technical posts about building for the web, and keeps a list of the things he has built.";

// The book opens on a blank recto, facing the leaf that says who wrote it.
// Phones have no facing page: the leaf above is the whole of it.
export const HomePage = Html.component({
	name: "HomePage",
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	head: () =>
		pageHead({
			title: SITE_NAME,
			description: DESCRIPTION,
			path: AppRoute.Home.href(),
			ogType: "website",
		}),
	view: (h) =>
		h.main
			.class("md:min-h-dvh md:px-12 md:py-16")
			.children(h.h1.class("sr-only").children(SITE_NAME)),
});
