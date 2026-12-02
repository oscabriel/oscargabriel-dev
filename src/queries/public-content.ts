import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { PublicApi } from "@/api/public-api";
import { ContentUnavailable } from "@/domain/content";
import type { Diary } from "@/domain/diary";
import { PostNotFound } from "@/domain/post";
import type { PostSummary, PublishedPost } from "@/domain/post";
import type { Project } from "@/domain/project";

// A failure of the API, logged and narrowed to the one error the pages
// handle: the content is unavailable.
function unavailable<A, E>(
	effect: Effect.Effect<A, E>
): Effect.Effect<A, ContentUnavailable> {
	return effect.pipe(
		Effect.tapError((failure) =>
			Effect.logWarning("Public content unavailable", failure)
		),
		Effect.mapError(() => new ContentUnavailable())
	);
}

// What the public pages read: posts, projects and the Letterboxd diary. The
// queries in src/queries fetch through it, so a page doesn't know where the
// data comes from. The server renders with the in-process implementation
// (src/server/public-content.ts, over D1, KV and the services behind
// /api), and the browser with `layerHttp`, over the same /api.
export class PublicContent extends Context.Service<
	PublicContent,
	{
		readonly listPosts: Effect.Effect<
			readonly PostSummary[],
			ContentUnavailable
		>;
		readonly postBySlug: (input: {
			readonly slug: string;
		}) => Effect.Effect<PublishedPost, PostNotFound | ContentUnavailable>;
		readonly listProjects: Effect.Effect<
			readonly Project[],
			ContentUnavailable
		>;
		readonly diary: Effect.Effect<Diary, ContentUnavailable>;
	}
>()("app/PublicContent") {
	// The browser's implementation, over PublicApi. Any failure but a missing
	// post is the API being unreachable or wrong: it is logged and narrowed to
	// ContentUnavailable.
	static readonly layerHttp = Layer.effect(
		this,
		Effect.gen(function* () {
			const client = yield* HttpApiClient.make(PublicApi);

			return PublicContent.of({
				listPosts: client.posts
					.list()
					.pipe(unavailable, Effect.withSpan("PublicContent.listPosts")),
				postBySlug: ({ slug }) =>
					client.posts.bySlug({ params: { slug } }).pipe(
						Effect.catchIf(Schema.is(PostNotFound), Effect.fail, (failure) =>
							Effect.fail(failure).pipe(unavailable)
						),
						Effect.withSpan("PublicContent.postBySlug", {
							attributes: { slug },
						})
					),
				listProjects: client.projects
					.list()
					.pipe(unavailable, Effect.withSpan("PublicContent.listProjects")),
				diary: client.watching
					.diary()
					.pipe(unavailable, Effect.withSpan("PublicContent.diary")),
			});
		})
	);
}
