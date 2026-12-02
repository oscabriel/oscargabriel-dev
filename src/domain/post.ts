import * as Schema from "effect/Schema";
// Posts as the API, the browser and the CLI see them. Plain Schemas only, so
// this module is safe to import anywhere, the browser included.
import { Markdown } from "effect/ui/html";

import { MediaFile } from "@/domain/media";
import { SLUG } from "@/posts/slug";

export const PostStatus = Schema.Literals(["draft", "published"]);

export type PostStatus = typeof PostStatus.Type;

// One heading of a post, in document order. `id` is the heading's anchor: the
// github-slugger slug of its text, so links to `#some-heading` written before
// the move to Effect UI still land.
export const TocEntry = Schema.Struct({
	id: Schema.String,
	text: Schema.String,
	level: Schema.Int,
});

export type TocEntry = typeof TocEntry.Type;

// A run of source text and the Twinkleplop token type that colours it (the
// stylesheet's `.tok.<type>` class). An empty type is plain text, such as the
// spaces between tokens. A tuple, not a struct, because a long post has
// thousands of these and ships them in the page state.
export const CodeSpan = Schema.Tuple([Schema.String, Schema.String]);

export type CodeSpan = typeof CodeSpan.Type;

// One highlighted code block: its lines, each a list of spans. `language` is
// the Twinkleplop language that tokenized it, or null when the fence named
// none or one Twinkleplop doesn't know, in which case every span is plain.
export const HighlightedCode = Schema.Struct({
	language: Schema.NullOr(Schema.String),
	lines: Schema.Array(Schema.Array(CodeSpan)),
});

export type HighlightedCode = typeof HighlightedCode.Type;

// A post body as it is rendered when saved: the parsed Markdown document, the
// highlighted code blocks, and the headings. `code[i]` belongs to the i-th
// CodeBlock of `doc` in a depth-first walk (into list items, block quotes and
// islands), and `toc[i]` to the i-th Heading in the same walk, so a view
// numbers them as it renders.
export const PostContent = Schema.Struct({
	doc: Markdown.Document,
	code: Schema.Array(HighlightedCode),
	toc: Schema.Array(TocEntry),
});

export type PostContent = typeof PostContent.Type;

// A line of the blog's contents page.
export const PostSummary = Schema.Struct({
	slug: Schema.String,
	title: Schema.String,
	summary: Schema.String,
	publishedAt: Schema.NullOr(Schema.Date),
});

export type PostSummary = typeof PostSummary.Type;

// A published post, ready to render.
export const PublishedPost = Schema.Struct({
	slug: Schema.String,
	title: Schema.String,
	summary: Schema.String,
	publishedAt: Schema.NullOr(Schema.Date),
	updatedAt: Schema.Date,
	headerImage: Schema.NullOr(MediaFile),
	headerImageCaption: Schema.NullOr(Schema.String),
	content: PostContent,
});

export type PublishedPost = typeof PublishedPost.Type;

// A line of the admin's post list.
export const AdminPostSummary = Schema.Struct({
	id: Schema.Int,
	slug: Schema.String,
	title: Schema.String,
	status: PostStatus,
	publishedAt: Schema.NullOr(Schema.Date),
	updatedAt: Schema.Date,
});

export type AdminPostSummary = typeof AdminPostSummary.Type;

// A post as the editor and the CLI load it: every editable field, drafts too.
export const AdminPost = Schema.Struct({
	id: Schema.Int,
	slug: Schema.String,
	title: Schema.String,
	summary: Schema.String,
	body: Schema.String,
	status: PostStatus,
	headerImageId: Schema.NullOr(Schema.Int),
	headerImageCaption: Schema.NullOr(Schema.String),
	headerImage: Schema.NullOr(MediaFile),
	publishedAt: Schema.NullOr(Schema.Date),
	createdAt: Schema.Date,
	updatedAt: Schema.Date,
});

export type AdminPost = typeof AdminPost.Type;

// What the editor sends. The fields a post is made of; the body is Markdown.
export const PostDraft = Schema.Struct({
	slug: Schema.String.check(Schema.isPattern(SLUG)),
	title: Schema.NonEmptyString,
	summary: Schema.String,
	body: Schema.String,
	headerImageId: Schema.NullOr(Schema.Int),
	headerImageCaption: Schema.NullOr(Schema.String),
});

export type PostDraft = typeof PostDraft.Type;

// An update: the draft, plus the `updatedAt` (in unix seconds) the sender last
// saw. With it, the save fails if the post changed since, so the browser and
// an agent can't silently overwrite each other. Without it, the save
// overwrites whatever is there.
export const PostUpdate = Schema.Struct({
	...PostDraft.fields,
	baseUpdatedAt: Schema.optionalKey(Schema.Int),
});

export type PostUpdate = typeof PostUpdate.Type;

export const PostStatusChange = Schema.Struct({
	id: Schema.Int,
	status: PostStatus,
	publishedAt: Schema.NullOr(Schema.Date),
});

export type PostStatusChange = typeof PostStatusChange.Type;

// What re-rendering every stored post did. `failed` lists the posts whose body
// the Markdown parser rejects; they keep their old rendering.
export const RerenderReport = Schema.Struct({
	rendered: Schema.Int,
	failed: Schema.Array(
		Schema.Struct({
			id: Schema.Int,
			slug: Schema.String,
			message: Schema.String,
		})
	),
});

export type RerenderReport = typeof RerenderReport.Type;

// No published post has this slug.
export class PostNotFound extends Schema.TaggedError<PostNotFound>()(
	"PostNotFound",
	{ slug: Schema.String },
	{ httpApiStatus: 404 }
) {}

// No post, draft or published, has this id.
export class PostIdNotFound extends Schema.TaggedError<PostIdNotFound>()(
	"PostIdNotFound",
	{ id: Schema.Int },
	{ httpApiStatus: 404 }
) {}

// The post changed since the `baseUpdatedAt` the save was based on.
export class PostChanged extends Schema.TaggedError<PostChanged>()(
	"PostChanged",
	{ id: Schema.Int },
	{ httpApiStatus: 412 }
) {}

// Another post already has this slug.
export class SlugTaken extends Schema.TaggedError<SlugTaken>()(
	"SlugTaken",
	{ slug: Schema.String },
	{ httpApiStatus: 409 }
) {}

// The body uses Markdown outside the renderer's vocabulary, such as raw HTML,
// footnotes, task lists or reference links. `line` is 1-based.
export class UnsupportedMarkdown extends Schema.TaggedError<UnsupportedMarkdown>()(
	"UnsupportedMarkdown",
	{ message: Schema.String, line: Schema.Int },
	{ httpApiStatus: 422 }
) {}
