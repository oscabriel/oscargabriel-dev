import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import * as HttpClientError from "effect/http/HttpClientError";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { AdminApi } from "@/api/admin-api";
import { AccessDenied } from "@/domain/access";
import { AdminUnavailable } from "@/domain/admin";
import {
	InvalidUpload,
	UnsupportedImage,
	UploadTooLarge,
} from "@/domain/media";
import type { MediaFile } from "@/domain/media";
import {
	PostChanged,
	PostIdNotFound,
	SlugTaken,
	UnsupportedMarkdown,
} from "@/domain/post";
import type {
	AdminPost,
	AdminPostSummary,
	PostDraft,
	PostStatusChange,
} from "@/domain/post";

// What every admin call can fail with besides its own errors: the author
// isn't signed in, or the API couldn't be used.
export type AdminFailure = AccessDenied | AdminUnavailable;

// The failures the admin answers in words of its own. Anything else the
// client raises (a dropped connection, a status the API doesn't declare, a
// body that doesn't decode) becomes AdminUnavailable.
const KnownFailure = Schema.Union([
	AccessDenied,
	PostIdNotFound,
	PostChanged,
	SlugTaken,
	UnsupportedMarkdown,
	UnsupportedImage,
	UploadTooLarge,
	InvalidUpload,
]);

const isKnownFailure = Schema.is(KnownFailure);

// A request that failed on the way, in words for the failure banner.
function describeClientError(failure: HttpClientError.HttpClientError): string {
	const { response } = failure;

	return response === undefined
		? "the admin API couldn’t be reached"
		: `the server answered ${response.status}`;
}

// Keeps the failures the caller handles and narrows the rest to
// AdminUnavailable, logging what was narrowed.
function narrow<A, E, R>(
	effect: Effect.Effect<A, E, R>
): Effect.Effect<
	A,
	Extract<E, typeof KnownFailure.Type> | AdminUnavailable,
	R
> {
	return effect.pipe(
		Effect.catchIf(
			(failure): failure is Extract<E, typeof KnownFailure.Type> =>
				isKnownFailure(failure),
			Effect.fail,
			(failure) =>
				Effect.logWarning("Admin API call failed", failure).pipe(
					Effect.andThen(
						Effect.fail(
							new AdminUnavailable({
								message: HttpClientError.isHttpClientError(failure)
									? describeClientError(failure)
									: "the server’s answer didn’t make sense",
							})
						)
					)
				)
		)
	);
}

// The admin's data: posts, drafts included, and the media library, read and
// written through /api/admin with the author's Access session. The admin
// runs in the browser only, so `layerHttp` is its one implementation; tests
// point its HttpClient at the real API served in memory.
export class AdminContent extends Context.Service<
	AdminContent,
	{
		readonly listPosts: Effect.Effect<
			readonly AdminPostSummary[],
			AdminFailure
		>;
		readonly postById: (input: {
			readonly id: number;
		}) => Effect.Effect<AdminPost, PostIdNotFound | AdminFailure>;
		readonly createPost: (input: {
			readonly draft: PostDraft;
		}) => Effect.Effect<
			AdminPost,
			SlugTaken | UnsupportedMarkdown | AdminFailure
		>;
		// Fails with PostChanged when `baseUpdatedAt` is given and the post
		// changed since.
		readonly updatePost: (input: {
			readonly id: number;
			readonly draft: PostDraft;
			readonly baseUpdatedAt: number | undefined;
		}) => Effect.Effect<
			AdminPost,
			| PostIdNotFound
			| PostChanged
			| SlugTaken
			| UnsupportedMarkdown
			| AdminFailure
		>;
		readonly publishPost: (input: {
			readonly id: number;
		}) => Effect.Effect<PostStatusChange, PostIdNotFound | AdminFailure>;
		readonly unpublishPost: (input: {
			readonly id: number;
		}) => Effect.Effect<PostStatusChange, PostIdNotFound | AdminFailure>;
		readonly deletePost: (input: {
			readonly id: number;
		}) => Effect.Effect<void, PostIdNotFound | AdminFailure>;
		readonly listMedia: Effect.Effect<readonly MediaFile[], AdminFailure>;
		readonly uploadImage: (input: {
			readonly file: File;
			readonly alt: string;
		}) => Effect.Effect<
			MediaFile,
			UnsupportedImage | UploadTooLarge | InvalidUpload | AdminFailure
		>;
	}
>()("app/AdminContent") {
	static readonly layerHttp = Layer.effect(
		this,
		Effect.gen(function* () {
			const client = yield* HttpApiClient.make(AdminApi);

			return AdminContent.of({
				listPosts: client.posts
					.list()
					.pipe(narrow, Effect.withSpan("AdminContent.listPosts")),
				postById: ({ id }) =>
					client.posts
						.byId({ params: { id } })
						.pipe(
							narrow,
							Effect.withSpan("AdminContent.postById", { attributes: { id } })
						),
				createPost: ({ draft }) =>
					client.posts
						.create({ payload: draft })
						.pipe(narrow, Effect.withSpan("AdminContent.createPost")),
				updatePost: ({ id, draft, baseUpdatedAt }) =>
					client.posts
						.update({
							params: { id },
							payload:
								baseUpdatedAt === undefined
									? draft
									: { ...draft, baseUpdatedAt },
						})
						.pipe(
							narrow,
							Effect.withSpan("AdminContent.updatePost", {
								attributes: { id },
							})
						),
				publishPost: ({ id }) =>
					client.posts.publish({ params: { id } }).pipe(
						narrow,
						Effect.withSpan("AdminContent.publishPost", {
							attributes: { id },
						})
					),
				unpublishPost: ({ id }) =>
					client.posts.unpublish({ params: { id } }).pipe(
						narrow,
						Effect.withSpan("AdminContent.unpublishPost", {
							attributes: { id },
						})
					),
				deletePost: ({ id }) =>
					client.posts.remove({ params: { id } }).pipe(
						Effect.asVoid,
						narrow,
						Effect.withSpan("AdminContent.deletePost", {
							attributes: { id },
						})
					),
				listMedia: client.media
					.list()
					.pipe(narrow, Effect.withSpan("AdminContent.listMedia")),
				uploadImage: ({ file, alt }) => {
					const form = new FormData();
					form.append("file", file, file.name);
					form.append("alt", alt);

					return client.media.upload({ payload: form }).pipe(
						narrow,
						Effect.withSpan("AdminContent.uploadImage", {
							attributes: { size: file.size },
						})
					);
				},
			});
		})
	);
}
