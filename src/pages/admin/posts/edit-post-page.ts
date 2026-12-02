import * as Cause from "effect/Cause";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { describeFailureSentence } from "@/admin/failure";
import { PostEditor } from "@/admin/post-editor";
import { Skeleton } from "@/components/skeleton";
import { adminHead } from "@/lib/head";
import { GetAdminPost } from "@/queries/admin";

// /admin/posts/:id: the post, loaded with every editable field, in the
// editor. The editor is keyed by the id, so switching posts starts a fresh
// editor instead of carrying one post's unsaved text into another.

function EditorPending<M>(h: Html.H<M>) {
	return h.div
		.attr("aria-busy", "true")
		.children(
			h.div
				.class("flex h-12 items-center border-b px-6")
				.children(Skeleton(h, "h-4 w-48")),
			h.div
				.class("w-full max-w-3xl space-y-6 px-6 py-8")
				.children(
					Skeleton(h, "h-9 w-3/4"),
					Skeleton(h, "h-8 w-full"),
					Skeleton(h, "h-16 w-full"),
					Skeleton(h, "h-64 w-full")
				)
		);
}

function Notice<M>(h: Html.H<M>, title: string, text: string) {
	return h.div
		.class("max-w-md p-8")
		.children(
			h.h1.class("text-lg font-semibold").children(title),
			h.p.class("mt-2 text-sm text-muted-foreground").children(text)
		);
}

export const EditPostPageNoDeps = Html.component({
	name: "EditPostPage",
	props: Schema.Struct({ id: Schema.Int }),
	model: Schema.Struct({}),
	message: Schema.Never,
	queries: {
		post: { query: GetAdminPost, args: ({ props }) => ({ id: props.id }) },
	},
}).make({
	init: () => ({}),
	update: ($) => $.model,
	head: ({ queries }) =>
		AsyncResult.isSuccess(queries.post)
			? adminHead(queries.post.value.title)
			: adminHead("Edit post"),
	view: (h) =>
		AsyncResult.match(h.queries.post, {
			onInitial: () => EditorPending(h),
			onFailure: ({ cause }) => {
				const failure = Cause.findErrorOption(cause);

				if (Option.isNone(failure)) {
					return Notice(
						h,
						"The post didn’t load",
						"Something went wrong. Reload the page to try again."
					);
				}

				return Match.valueTags(failure.value, {
					PostIdNotFound: () =>
						Notice(
							h,
							"This post doesn’t exist",
							"It may have been deleted. Choose another post from the list."
						),
					AccessDenied: (denied) =>
						Notice(h, "The post didn’t load", describeFailureSentence(denied)),
					AdminUnavailable: (unavailable) =>
						Notice(
							h,
							"The post didn’t load",
							`${describeFailureSentence(unavailable)} Reload the page to try again.`
						),
				});
			},
			onSuccess: ({ value: post }) =>
				PostEditor(h, { key: String(post.id), props: { post } }),
		}),
});

export const EditPostPage = EditPostPageNoDeps.pipe(
	Component.provide(GetAdminPost.layer)
);
