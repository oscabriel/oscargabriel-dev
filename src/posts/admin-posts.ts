import { and, eq, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import { Markdown } from "effect/ui/html";

import { Db } from "@/db/db";
import { Posts } from "@/db/schema";
import type {
	AdminPost,
	AdminPostSummary,
	PostDraft,
	PostStatus,
	PostStatusChange,
	PostUpdate,
	RerenderReport,
	UnsupportedMarkdown,
} from "@/domain/post";
import { PostChanged, PostIdNotFound, SlugTaken } from "@/domain/post";
import { renderPostContent } from "@/posts/content";
import { renderPost } from "@/posts/render";

const now = sql`(unixepoch())`;

// The columns a save writes from the body: the rendering readers get, plus the
// old site's HTML, kept as a rollback net until the `html` column is dropped.
function renderedColumns(body: string) {
	return Result.map(renderPostContent(body), ({ doc, code, toc }) => ({
		html: renderPost(body).html,
		doc: Markdown.encodeDocument(doc),
		code,
		toc,
	}));
}

// Admin-side post access: sees drafts as well as published posts.
export class AdminPosts extends Context.Service<
	AdminPosts,
	{
		readonly listAll: Effect.Effect<readonly AdminPostSummary[]>;
		readonly byId: (id: number) => Effect.Effect<AdminPost, PostIdNotFound>;
		readonly create: (
			draft: PostDraft
		) => Effect.Effect<AdminPost, SlugTaken | UnsupportedMarkdown>;
		readonly update: (
			id: number,
			update: PostUpdate
		) => Effect.Effect<
			AdminPost,
			SlugTaken | UnsupportedMarkdown | PostIdNotFound | PostChanged
		>;
		readonly publish: (
			id: number
		) => Effect.Effect<PostStatusChange, PostIdNotFound>;
		readonly unpublish: (
			id: number
		) => Effect.Effect<PostStatusChange, PostIdNotFound>;
		readonly remove: (
			id: number
		) => Effect.Effect<{ readonly id: number }, PostIdNotFound>;
		readonly rerenderAll: Effect.Effect<RerenderReport>;
	}
>()("app/AdminPosts", {
	make: Effect.gen(function* () {
		const db = yield* Db;

		const listAll = Effect.fn("AdminPosts.listAll")(function* () {
			return yield* db.query.Posts.findMany({
				columns: {
					id: true,
					slug: true,
					title: true,
					status: true,
					publishedAt: true,
					updatedAt: true,
				},
				orderBy: { updatedAt: "desc" },
			}).pipe(Effect.orDie);
		});

		const byId = Effect.fn("AdminPosts.byId")(function* (id: number) {
			const found = yield* db.query.Posts.findFirst({
				columns: {
					id: true,
					slug: true,
					title: true,
					summary: true,
					body: true,
					status: true,
					headerImageId: true,
					headerImageCaption: true,
					publishedAt: true,
					createdAt: true,
					updatedAt: true,
				},
				where: { id },
				with: { headerImage: true },
			}).pipe(Effect.orDie, Effect.map(Option.fromUndefinedOr));

			if (Option.isNone(found)) {
				return yield* new PostIdNotFound({ id });
			}

			return found.value;
		});

		function ensureSlugFree(slug: string, id: number | undefined) {
			return db.query.Posts.findFirst({
				columns: { id: true },
				where: id === undefined ? { slug } : { slug, id: { ne: id } },
			}).pipe(
				Effect.orDie,
				Effect.flatMap((clash) =>
					clash === undefined
						? Effect.void
						: Effect.fail(new SlugTaken({ slug }))
				),
				Effect.withSpan("AdminPosts.ensureSlugFree")
			);
		}

		// Renders on save, so readers only ever get a stored rendering.
		const create = Effect.fn("AdminPosts.create")(function* (draft: PostDraft) {
			yield* ensureSlugFree(draft.slug, undefined);
			const rendered = yield* Effect.fromResult(renderedColumns(draft.body));

			const created = yield* db
				.insert(Posts)
				.values({ ...draft, ...rendered, updatedAt: now })
				.returning({ id: Posts.id })
				.pipe(Effect.orDie);

			const row = yield* Effect.fromNullishOr(created[0]).pipe(Effect.orDie);

			return yield* byId(row.id).pipe(Effect.orDie);
		});

		const update = Effect.fn("AdminPosts.update")(function* (
			id: number,
			{ baseUpdatedAt, ...draft }: PostUpdate
		) {
			yield* ensureSlugFree(draft.slug, id);
			const rendered = yield* Effect.fromResult(renderedColumns(draft.body));

			// The check sits in the WHERE clause, so no write can land between it
			// and this one. `updatedAt` counts seconds: two saves inside the
			// same second look alike, which one author can live with.
			const updated = yield* db
				.update(Posts)
				.set({ ...draft, ...rendered, updatedAt: now })
				.where(
					baseUpdatedAt === undefined
						? eq(Posts.id, id)
						: and(
								eq(Posts.id, id),
								eq(
									Posts.updatedAt,
									DateTime.toDateUtc(DateTime.makeUnsafe(baseUpdatedAt * 1000))
								)
							)
				)
				.returning({ id: Posts.id })
				.pipe(Effect.orDie);

			if (updated.length > 0) {
				return yield* byId(id).pipe(Effect.orDie);
			}

			// Nothing matched: either the post is gone or it moved on.
			const exists = yield* db.query.Posts.findFirst({
				columns: { id: true },
				where: { id },
			}).pipe(Effect.orDie);

			return yield* exists === undefined
				? new PostIdNotFound({ id })
				: new PostChanged({ id });
		});

		// `publishedAt` is set on the first publish only; unpublishing keeps
		// it, so a republished post keeps its original date.
		const setStatus = Effect.fn("AdminPosts.setStatus")(function* (
			id: number,
			status: PostStatus
		) {
			const updated = yield* db
				.update(Posts)
				.set({
					status,
					publishedAt:
						status === "published"
							? sql`coalesce(${Posts.publishedAt}, unixepoch())`
							: undefined,
				})
				.where(eq(Posts.id, id))
				.returning({
					id: Posts.id,
					status: Posts.status,
					publishedAt: Posts.publishedAt,
				})
				.pipe(Effect.orDie);

			return yield* Effect.fromNullishOr(updated[0]).pipe(
				Effect.mapError(() => new PostIdNotFound({ id }))
			);
		});

		function publish(id: number) {
			return setStatus(id, "published");
		}

		function unpublish(id: number) {
			return setStatus(id, "draft");
		}

		// Published posts can be deleted too; the editor asks first. The header
		// image stays, since media rows are shared across posts.
		const remove = Effect.fn("AdminPosts.remove")(function* (id: number) {
			const deleted = yield* db
				.delete(Posts)
				.where(eq(Posts.id, id))
				.returning({ id: Posts.id })
				.pipe(Effect.orDie);

			return yield* Effect.fromNullishOr(deleted[0]).pipe(
				Effect.mapError(() => new PostIdNotFound({ id }))
			);
		});

		// Renders every stored body again with the current renderer: the
		// backfill for the `doc` and `code` columns, and the way to pick up a
		// renderer change. `updatedAt` stays, so pulled files don't conflict, and
		// so does `html`. A body the parser rejects keeps its old rendering and
		// is listed in the report.
		const rerenderAll = Effect.fn("AdminPosts.rerenderAll")(function* () {
			const rows = yield* db.query.Posts.findMany({
				columns: { id: true, slug: true, body: true },
				orderBy: { id: "asc" },
			}).pipe(Effect.orDie);

			const failed: RerenderReport["failed"][number][] = [];
			let rendered = 0;

			for (const row of rows) {
				const result = renderPostContent(row.body);

				if (Result.isFailure(result)) {
					yield* Effect.logWarning("Post body doesn't parse", {
						id: row.id,
						slug: row.slug,
						message: result.failure.message,
					});
					failed.push({
						id: row.id,
						slug: row.slug,
						message: result.failure.message,
					});
					continue;
				}

				const { doc, code, toc } = result.success;

				yield* db
					.update(Posts)
					.set({ doc: Markdown.encodeDocument(doc), code, toc })
					.where(eq(Posts.id, row.id))
					.pipe(Effect.orDie);

				rendered += 1;
			}

			return { rendered, failed };
		});

		return {
			listAll: listAll(),
			byId,
			create,
			update,
			publish,
			unpublish,
			remove,
			rerenderAll: rerenderAll(),
		};
	}),
}) {
	static readonly layer = Layer.effect(this, this.make).pipe(
		Layer.provide(Db.layer)
	);
}
