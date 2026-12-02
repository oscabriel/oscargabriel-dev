import * as Schema from "effect/Schema";
import { Query } from "effect/ui";

import { ContentUnavailable } from "@/domain/content";
import { PostNotFound, PostSummary, PublishedPost } from "@/domain/post";
import { PublicContent } from "@/queries/public-content";

// The blog's contents page: every published post, newest first.
export class ListPosts extends Query.Service<ListPosts>()("posts/ListPosts", {
	success: Schema.Array(PostSummary),
	error: ContentUnavailable,
	staleTime: "1 minute",
}) {
	static readonly layer = this.toLayer(
		PublicContent.useSync((content) => () => content.listPosts)
	);
}

// One published post by its slug. A slug no published post has fails with
// PostNotFound, which the page renders as "No such page" and the server
// answers with a 404.
export class GetPost extends Query.Service<GetPost>()("posts/GetPost", {
	args: { slug: Schema.String },
	success: PublishedPost,
	error: Schema.Union([PostNotFound, ContentUnavailable]),
	staleTime: "1 minute",
}) {
	static readonly layer = this.toLayer(
		PublicContent.useSync((content) => content.postBySlug)
	);
}
