import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Component, Router, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { Leaf } from "@/components/leaf";
import { ThumbIndex, groupSections } from "@/components/table-of-contents";
import type { PublishedPost } from "@/domain/post";
import { adminHead, siteHead } from "@/lib/head";
import { AdminLoadFailed, AdminPending } from "@/pages/admin/admin-shell";
import { BlogIndexPage } from "@/pages/blog/blog-index-page";
import { PostPage, isMissingPost } from "@/pages/blog/post-page";
import { CvPage } from "@/pages/cv-page";
import { GalleryPage } from "@/pages/gallery-page";
import { HomePage } from "@/pages/home-page";
import { NotFoundPage } from "@/pages/not-found";
import { ProjectsPage } from "@/pages/projects-page";
import { WatchingPage } from "@/pages/watching-page";
import { GetPost } from "@/queries/posts";
import { AppRoute, isAdminRoute } from "@/routes";

// Tailwind's md breakpoint. Below it the leaf sits above the page rather
// than beside it, so there is no fore-edge for a page to turn from.
const PHONE_QUERY = "(width < 48rem)";

// The admin's chunk: the editor, the parser and Twinkleplop never load for a
// reader. Only the `import()` names its module.
const AdminPage = Component.lazy(
	"AdminPage",
	async () =>
		await import("@/pages/admin/admin-page").then((module) => module.AdminPage)
);

export const AppMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: AppRoute },
	ChangedScreenWidth: { phone: Schema.Boolean },
	MissedPost: {},
});

export type AppMessage = typeof AppMessage.Type;

export const AppModel = Schema.Struct({
	route: AppRoute,
	// Below md, where the page never turns.
	phone: Schema.Boolean,
	// The slug of the post route whose post doesn't exist, which the server
	// answers with a 404 (src/server/pages.ts). Set from the `post` query.
	missingSlug: Schema.NullOr(Schema.String),
});

export type AppModel = typeof AppModel.Type;

function postSlugOf(route: AppRoute): string | undefined {
	return AppRoute.guards.Post(route) ? route.params.slug : undefined;
}

// The open post's sections, for the leaf's thumb index: only once the post
// on screen has loaded, and only when it has sections to list. Keyed by the
// slug, so a newly opened post starts with its sections folded.
function OpenPostSections(
	h: Html.H<AppMessage>,
	route: AppRoute,
	post: AsyncResult.AsyncResult<PublishedPost, unknown>
) {
	const slug = postSlugOf(route);

	if (
		slug === undefined ||
		!AsyncResult.isSuccess(post) ||
		post.value.slug !== slug ||
		groupSections(post.value.content.toc).length === 0
	) {
		return null;
	}

	return ThumbIndex(h, { key: slug, props: { toc: post.value.content.toc } });
}

// The page for a route. Each is keyed by its path, so a new path mounts a
// fresh page; the admin keeps one instance across its routes, so its post
// list stays put while the editor changes.
function PageOf(h: Html.H<AppMessage>, route: AppRoute) {
	const key = AppRoute.printPath(route);

	return AppRoute.match(route, {
		Home: () => HomePage(h, { key }),
		Blog: () => BlogIndexPage(h, { key }),
		Post: ({ params }) => PostPage(h, { key, props: { slug: params.slug } }),
		Projects: () => ProjectsPage(h, { key }),
		Cv: () => CvPage(h, { key }),
		Gallery: () => GalleryPage(h, { key }),
		Watching: () => WatchingPage(h, { key }),
		NotFound: () => NotFoundPage(h, { key }),
		Admin: () => null,
		AdminNewPost: () => null,
		AdminPost: () => null,
	});
}

// The root: the route, the book (the leaf that never moves and the page that
// turns), and the admin beside it.
export const AppNoDeps = Html.component({
	name: "App",
	props: Schema.Struct({ route: AppRoute }),
	model: AppModel,
	message: AppMessage,
	queries: {
		// The open post, read here as well as by the page (one cache entry,
		// one fetch): the root answers its status, and the leaf shows its
		// sections.
		post: {
			query: GetPost,
			args: ({ model }) => {
				const slug = postSlugOf(model.route);

				return slug === undefined ? undefined : { slug };
			},
			onChange: (result) =>
				isMissingPost(result) ? AppMessage.MissedPost() : undefined,
		},
	},
}).make({
	init: ($) => ({ route: $.props.route, phone: false, missingSlug: null }),
	update: {
		// Only a new page turns the page. A section link or a heading anchor
		// changes the hash alone and keeps the path; phones never turn it.
		ChangedRoute: ($, { route }) => {
			const step = $.evolve({ route });

			const turned =
				AppRoute.printPath(route) !== AppRoute.printPath($.model.route);

			return turned && !$.model.phone ? step.viewTransition() : step;
		},
		ChangedScreenWidth: ($, { phone }) => $.evolve({ phone }),
		MissedPost: ($) =>
			$.evolve({ missingSlug: postSlugOf($.model.route) ?? null }),
	},
	subscriptions: ({ model }) => [
		Router.subscription(AppRoute, model.route, (route) =>
			AppMessage.ChangedRoute({ route })
		),
		HtmlSubscription.onMediaQuery(PHONE_QUERY, (phone) =>
			AppMessage.ChangedScreenWidth({ phone })
		),
	],
	head: ({ model }) =>
		isAdminRoute(model.route)
			? [...siteHead(), ...adminHead("Admin")]
			: siteHead(),
	view: (h, model) => {
		const { route } = model;

		if (isAdminRoute(route)) {
			return AdminPage(h, {
				key: "admin",
				props: { route },
				fallback: (result) =>
					AsyncResult.isFailure(result) ? AdminLoadFailed(h) : AdminPending(h),
			});
		}

		// The book: a left leaf that never moves and a right leaf that turns.
		return h.div
			.class(
				"min-h-dvh md:grid md:grid-cols-[20rem_minmax(0,1fr)] lg:grid-cols-[22rem_minmax(0,1fr)]"
			)
			.children(
				Leaf(h, {
					route,
					sections: [OpenPostSections(h, route, h.queries.post)],
				}),
				h.div.class("min-w-0").children(PageOf(h, route))
			);
	},
});

// The root provides the post query, so the post page below it shares the
// root's instance and its cache: one fetch for the status and the page.
export const App = AppNoDeps.pipe(Component.provide(GetPost.layer));
