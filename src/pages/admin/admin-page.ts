import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { describeFailureSentence } from "@/admin/failure";
import { PostEditor } from "@/admin/post-editor";
import { Button, ButtonLink } from "@/components/button";
import { AccessDenied } from "@/domain/access";
import type { AdminUnavailable } from "@/domain/admin";
import type { AdminPostSummary } from "@/domain/post";
import { adminHead } from "@/lib/head";
import { AdminPending } from "@/pages/admin/admin-shell";
import { EditPostPage } from "@/pages/admin/posts/edit-post-page";
import { formatPublishedAt } from "@/posts/date";
import { ListAdminPosts } from "@/queries/admin";
import { AdminContent } from "@/queries/admin-content";
import { AdminRoute, AppRoute } from "@/routes";

// The admin: the post list beside the page for the route (the home, a new
// draft or a post's editor). It runs in the browser only: Access gates the
// paths at the edge, its data is read with the author's Access session, and
// its chunk (the editor, the parser, Twinkleplop) never reaches a reader.
// The root loads it with Component.lazy and the server renders the root's
// fallback, AdminPending (admin-shell.ts).

const AdminPageMessage = UiSchema.TaggedEnum({ ClickedTryAgain: {} });

type AdminPageMessage = typeof AdminPageMessage.Type;

type H = Html.H<AdminPageMessage>;

// Asks for the post list again, after signing in through Access.
const RetryAdmin = Command.make("RetryAdmin", {}, () =>
	ListAdminPosts.invalidate().pipe(Effect.as(Component.noop))
);

const isAccessDenied = Schema.is(AccessDenied);

function titleOf(route: AdminRoute): string {
	if (AppRoute.guards.AdminNewPost(route)) {
		return "New post";
	}

	return AppRoute.guards.AdminPost(route) ? "Edit post" : "Admin";
}

function PostList(
	h: H,
	posts: readonly AdminPostSummary[],
	openId: number | null
) {
	if (posts.length === 0) {
		return h.p
			.class("px-4 py-2 text-xs text-muted-foreground")
			.children("Nothing written yet.");
	}

	return h.ul.class("m-0 list-none p-0 pb-2").children(
		...posts.map((post) =>
			h.li.key(String(post.id)).children(
				h.a
					.attrs({
						href: AppRoute.AdminPost.href({ params: { id: post.id } }),
						"aria-current": post.id === openId ? "page" : undefined,
					})
					.class(
						"block px-4 py-2 text-foreground no-underline hover:bg-muted aria-[current=page]:bg-muted"
					)
					.children(
						h.span.class("line-clamp-2 text-sm").children(post.title),
						h.span
							.class("text-xs text-muted-foreground")
							.children(
								post.status === "draft" || post.publishedAt === null
									? "Draft"
									: formatPublishedAt(post.publishedAt)
							)
					)
			)
		)
	);
}

function tallyOf(posts: readonly AdminPostSummary[]): string {
	const drafts = posts.filter((post) => post.status === "draft").length;
	const published = posts.length - drafts;

	if (drafts === 0) {
		return `${published} published, no drafts.`;
	}

	return `${published} published, ${drafts} ${drafts === 1 ? "draft" : "drafts"}.`;
}

function AdminHome(h: H, posts: readonly AdminPostSummary[]) {
	const empty = posts.length === 0;

	return h.div
		.class("max-w-md p-8")
		.children(
			h.h1
				.class("text-lg font-semibold")
				.children(empty ? "No posts yet" : "Pick up where you left off"),
			h.p
				.class("mt-2 text-sm text-muted-foreground")
				.children(
					empty
						? "Start a post; it stays a draft until you publish it."
						: `${tallyOf(posts)} Choose a post from the list to edit it, or start a new one.`
				),
			ButtonLink(h, AppRoute.AdminNewPost.href())
				.class("mt-4")
				.children("New post")
		);
}

function RoutePage(
	h: H,
	route: AdminRoute,
	posts: readonly AdminPostSummary[]
) {
	if (AppRoute.guards.AdminNewPost(route)) {
		return PostEditor(h, { key: "new", props: { post: null } });
	}

	if (AppRoute.guards.AdminPost(route)) {
		const { id } = route.params;

		return EditPostPage(h, { key: String(id), props: { id } });
	}

	return AdminHome(h, posts);
}

function Layout(h: H, route: AdminRoute, posts: readonly AdminPostSummary[]) {
	const openId = AppRoute.guards.AdminPost(route) ? route.params.id : null;

	return h.div
		.attr("data-admin", "")
		.class("min-h-dvh md:grid md:grid-cols-[17rem_minmax(0,1fr)]")
		.children(
			h.aside
				.class(
					"flex flex-col border-b md:sticky md:top-0 md:h-dvh md:border-r md:border-b-0"
				)
				.children(
					h.div
						.class("flex items-center justify-between gap-2 px-4 py-3")
						.children(
							h.a
								.attr("href", AppRoute.Admin.href())
								.class("text-sm font-semibold text-foreground no-underline")
								.children("Posts"),
							ButtonLink(h, AppRoute.AdminNewPost.href(), {
								size: "sm",
							}).children("New post")
						),
					h.nav
						.attr("aria-label", "Posts")
						.class("max-h-64 min-h-0 flex-1 overflow-y-auto md:max-h-none")
						.children(PostList(h, posts, openId)),
					h.a
						.attr("href", AppRoute.Blog.href())
						.class(
							"hidden border-t px-4 py-3 text-xs text-muted-foreground no-underline hover:text-foreground md:block"
						)
						.children("View the blog")
				),
			h.main.class("min-w-0").children(RoutePage(h, route, posts))
		);
}

function AdminError(h: H, cause: Cause.Cause<AccessDenied | AdminUnavailable>) {
	const failure = Cause.findErrorOption(cause);
	const signedOut = Option.exists(failure, isAccessDenied);
	let text = "Something went wrong. Reload the page to try again.";

	if (signedOut) {
		text =
			"Admin requests need a Cloudflare Access login. Sign in through Access, then reload this page.";
	} else if (Option.isSome(failure)) {
		text = describeFailureSentence(failure.value);
	}

	return h.main
		.attr("data-admin", "")
		.class("max-w-md p-8")
		.children(
			h.h1
				.class("text-lg font-semibold")
				.children(signedOut ? "You’re not signed in" : "The admin didn’t load"),
			h.p.class("mt-2 text-sm text-muted-foreground").children(text),
			Button(h, { variant: "outline" })
				.class("mt-4")
				.on("click", AdminPageMessage.ClickedTryAgain())
				.children("Try again")
		);
}

export const AdminPageNoDeps = Html.component({
	name: "AdminPage",
	props: Schema.Struct({ route: AdminRoute }),
	model: Schema.Struct({}),
	message: AdminPageMessage,
	queries: {
		posts: { query: ListAdminPosts, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		ClickedTryAgain: ($) => $.set($.model).run(RetryAdmin.make()),
	},
	head: ({ props }) => adminHead(titleOf(props.route)),
	view: (h) =>
		AsyncResult.match(h.queries.posts, {
			onInitial: () => AdminPending(h),
			onFailure: ({ cause }) => AdminError(h, cause),
			onSuccess: ({ value: posts }) => Layout(h, h.props.route, posts),
		}),
});

// `server: false` keeps the admin off the server: it renders the caller's
// fallback there, and the client builds it fresh. AdminContent is provided
// here, once, for every query and Command below; the entry module provides
// the HttpClient.
export const AdminPage = AdminPageNoDeps.pipe(
	Component.provide(
		ListAdminPosts.layer.pipe(Layer.provideMerge(AdminContent.layerHttp)),
		{ server: false }
	)
);
