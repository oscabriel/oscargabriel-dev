import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { Db } from "@/db/db";
import type { PostSummary, PublishedPost } from "@/domain/post";
import { PostContent, PostNotFound } from "@/domain/post";
import { renderPostContent } from "@/posts/content";

const decodeContent = Schema.decodeUnknownEffect(PostContent);

// What a posts row holds of its rendering.
interface StoredRendering {
	readonly body: string;
	readonly doc: unknown;
	readonly code: unknown;
	readonly toc: unknown;
}

// Renders the body on the fly, without writing it back. A body the parser
// rejects is a defect: saving refuses such bodies, and `rerender` reports
// them.
function renderOnTheFly(body: string, reason: string) {
	return Effect.logWarning(
		`${reason}; rendering it on the fly. Run \`bun run posts rerender\`.`
	).pipe(
		Effect.andThen(Effect.fromResult(renderPostContent(body))),
		Effect.orDie
	);
}

// The rendering saved with the post. It is a cache of the body: a post saved
// before the `doc` column existed has none, and one saved by an older Effect
// UI may no longer decode (Effect 4.2 added `checked` to every list item).
// Either is rendered from the body instead, so a stale cache never fails a
// reader.
export const storedContent = Effect.fn("Posts.storedContent")(function* (
	row: StoredRendering
) {
	if (row.doc === null) {
		return yield* renderOnTheFly(row.body, "Post has no stored document");
	}

	return yield* decodeContent({
		doc: row.doc,
		code: row.code,
		toc: row.toc,
	}).pipe(
		Effect.catchTag("SchemaError", () =>
			renderOnTheFly(row.body, "Post's stored document no longer decodes")
		)
	);
});

export class Posts extends Context.Service<
	Posts,
	{
		readonly listPublished: Effect.Effect<readonly PostSummary[]>;
		readonly bySlug: (
			slug: string
		) => Effect.Effect<PublishedPost, PostNotFound>;
	}
>()("app/Posts", {
	make: Effect.gen(function* () {
		const db = yield* Db;

		const listPublished = Effect.fn("Posts.listPublished")(function* () {
			return yield* db.query.Posts.findMany({
				columns: { slug: true, title: true, summary: true, publishedAt: true },
				where: { status: "published" },
				orderBy: { publishedAt: "desc" },
			}).pipe(Effect.orDie);
		});

		const bySlug = Effect.fn("Posts.bySlug")(function* (slug: string) {
			const found = yield* db.query.Posts.findFirst({
				where: { slug, status: "published" },
				with: { headerImage: true },
			}).pipe(Effect.orDie, Effect.map(Option.fromUndefinedOr));

			if (Option.isNone(found)) {
				return yield* new PostNotFound({ slug });
			}

			const post = found.value;

			return {
				slug: post.slug,
				title: post.title,
				summary: post.summary,
				publishedAt: post.publishedAt,
				updatedAt: post.updatedAt,
				headerImage: post.headerImage,
				headerImageCaption: post.headerImageCaption,
				content: yield* storedContent(post),
			};
		});

		return { listPublished: listPublished(), bySlug };
	}),
}) {
	static readonly layer = Layer.effect(this, this.make).pipe(
		Layer.provide(Db.layer)
	);
}
