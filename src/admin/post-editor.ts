import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import {
	Command,
	Component,
	Router,
	Subscription,
	UiSchema,
	UiStruct,
} from "effect/ui";
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html";

import { describeFailure } from "@/admin/failure";
import { HeaderImageField } from "@/admin/header-image-field";
import { AdminNavigation } from "@/admin/navigation";
import { PostPreview } from "@/admin/post-preview";
import { ActionMenu } from "@/components/action-menu";
import type { ActionMenuItem } from "@/components/action-menu";
import { Button } from "@/components/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
	Field,
	FieldDescription,
	FieldError,
	FieldLabel,
	textareaClass,
} from "@/components/field";
import { Icon } from "@/components/icons";
import { PressToggle } from "@/components/toggle";
import { AccessDenied } from "@/domain/access";
import { AdminUnavailable } from "@/domain/admin";
import { MediaFile } from "@/domain/media";
import {
	AdminPost,
	PostChanged,
	PostDraft,
	PostIdNotFound,
	PostStatusChange,
	SlugTaken,
	UnsupportedMarkdown,
} from "@/domain/post";
import { SLUG, slugify } from "@/posts/slug";
import { GetAdminPost, ListAdminPosts } from "@/queries/admin";
import { AdminContent } from "@/queries/admin-content";
import { AppRoute } from "@/routes";

// The post editor: the fields, a live preview, and the actions that save,
// publish, unpublish and delete. With no `post` it writes a new draft and
// moves to the draft's URL once it's saved.

// ---------------------------------------------------------------------------
// The draft
// ---------------------------------------------------------------------------

// What the editor edits. The header image is kept whole, not as an id, so
// the preview can show one picked a moment ago.
const Draft = Schema.Struct({
	slug: Schema.String,
	title: Schema.String,
	summary: Schema.String,
	body: Schema.String,
	headerImage: Schema.NullOr(MediaFile),
	headerImageCaption: Schema.NullOr(Schema.String),
});

type Draft = typeof Draft.Type;

const EMPTY_DRAFT: Draft = {
	slug: "",
	title: "",
	summary: "",
	body: "",
	headerImage: null,
	headerImageCaption: null,
};

function toDraft(post: AdminPost): Draft {
	return {
		slug: post.slug,
		title: post.title,
		summary: post.summary,
		body: post.body,
		headerImage: post.headerImage,
		headerImageCaption: post.headerImageCaption,
	};
}

function toPostDraft(draft: Draft): PostDraft {
	return {
		slug: draft.slug,
		title: draft.title,
		summary: draft.summary,
		body: draft.body,
		headerImageId: draft.headerImage?.id ?? null,
		headerImageCaption: draft.headerImageCaption,
	};
}

function sameDraft(a: Draft, b: Draft): boolean {
	return (
		a.slug === b.slug &&
		a.title === b.title &&
		a.summary === b.summary &&
		a.body === b.body &&
		(a.headerImage?.id ?? null) === (b.headerImage?.id ?? null) &&
		a.headerImageCaption === b.headerImageCaption
	);
}

// The save's conflict check counts whole seconds, as the server stores them.
function unixSeconds(date: Date): number {
	return Math.floor(date.getTime() / 1000);
}

const LINE_BREAKS = /\r?\n/gu;

function titleProblem(draft: Draft): string | null {
	return draft.title.trim() === "" ? "Give the post a title." : null;
}

function slugProblem(draft: Draft): string | null {
	if (draft.slug === "") {
		return "Add a slug. It becomes the post’s URL.";
	}

	if (!SLUG.test(draft.slug)) {
		return "Use lowercase letters, numbers and single hyphens, like my-first-post.";
	}

	return null;
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

const SaveFailure = Schema.Union([
	PostIdNotFound,
	PostChanged,
	SlugTaken,
	UnsupportedMarkdown,
	AccessDenied,
	AdminUnavailable,
]);

const StatusFailure = Schema.Union([
	PostIdNotFound,
	AccessDenied,
	AdminUnavailable,
]);

// Creates the post when `id` is null, and otherwise updates it, failing with
// PostChanged when it changed since `baseUpdatedAt`. The saved post goes
// straight into the editor's entry, so the page doesn't fetch it again.
export class SavePost extends Command.Service<SavePost>()("admin/SavePost", {
	args: {
		id: Schema.NullOr(Schema.Int),
		draft: PostDraft,
		baseUpdatedAt: Schema.NullOr(Schema.Int),
	},
	success: AdminPost,
	error: SaveFailure,
	mode: "queue",
	// The post's entry is covered too: the write lands in it, and a new
	// post's id isn't known until the save answers.
	invalidates: () => [ListAdminPosts, GetAdminPost],
	writes: (saved) => [GetAdminPost.set({ id: saved.id }, saved)],
}) {
	static readonly layer = this.toLayer(
		AdminContent.useSync(
			(content) =>
				({ id, draft, baseUpdatedAt }) =>
					id === null
						? content.createPost({ draft })
						: content.updatePost({
								id,
								draft,
								baseUpdatedAt: baseUpdatedAt ?? undefined,
							})
		)
	);
}

// The list and the editor show the new status at once; a failure puts the
// old one back.
export function patchStatus(
	id: number,
	status: "draft" | "published"
): readonly [
	ReturnType<typeof ListAdminPosts.patchAll>,
	ReturnType<typeof GetAdminPost.patch>,
] {
	return [
		ListAdminPosts.patchAll((rows) =>
			rows.map((row) =>
				row.id === id
					? {
							...row,
							status,
							publishedAt:
								status === "published"
									? (row.publishedAt ?? new Date())
									: row.publishedAt,
						}
					: row
			)
		),
		GetAdminPost.patch({ id }, (post) => ({
			...post,
			status,
			publishedAt:
				status === "published"
					? (post.publishedAt ?? new Date())
					: post.publishedAt,
		})),
	];
}

export class PublishPost extends Command.Service<PublishPost>()(
	"admin/PublishPost",
	{
		args: { id: Schema.Int },
		success: PostStatusChange,
		error: StatusFailure,
		mode: "queue",
		optimistic: ({ id }) => patchStatus(id, "published"),
		invalidates: ({ id }) => [ListAdminPosts, GetAdminPost.entry({ id })],
	}
) {
	static readonly layer = this.toLayer(
		AdminContent.useSync((content) => content.publishPost)
	);
}

export class UnpublishPost extends Command.Service<UnpublishPost>()(
	"admin/UnpublishPost",
	{
		args: { id: Schema.Int },
		success: PostStatusChange,
		error: StatusFailure,
		mode: "queue",
		optimistic: ({ id }) => patchStatus(id, "draft"),
		invalidates: ({ id }) => [ListAdminPosts, GetAdminPost.entry({ id })],
	}
) {
	static readonly layer = this.toLayer(
		AdminContent.useSync((content) => content.unpublishPost)
	);
}

// The post leaves the list at once. Its own entry isn't refetched: the
// editor leaves for /admin as the delete succeeds.
export class DeletePost extends Command.Service<DeletePost>()(
	"admin/DeletePost",
	{
		args: { id: Schema.Int },
		success: Schema.Void,
		error: StatusFailure,
		optimistic: ({ id }) => [
			ListAdminPosts.patchAll((rows) => rows.filter((row) => row.id !== id)),
		],
		invalidates: () => [ListAdminPosts],
	}
) {
	static readonly layer = this.toLayer(
		AdminContent.useSync((content) => content.deletePost)
	);
}

// The preview waits for typing to pause this long before it renders again,
// so a long body doesn't slow each keystroke.
const PREVIEW_DELAY = "150 millis";

// Wide enough for the text and the preview side by side (Tailwind's `xl`).
const SIDE_BY_SIDE = "(min-width: 80rem)";

const TITLE_REF = Html.ref("post-title", "textarea");
const SLUG_REF = Html.ref("post-slug", "input");

// One editor is on the page at a time, so fixed ids name its controls.
const TITLE_ERROR_ID = "post-title-error";
const SLUG_ID = "post-slug";
const SLUG_ERROR_ID = "post-slug-error";
const SUMMARY_ID = "post-summary";
const BODY_ID = "post-body";

const CHANGED_ELSEWHERE =
	"The post didn’t save: it changed somewhere else since you opened it, maybe from the terminal. Copy your text, reload the page and paste it back in.";

const SLUG_TAKEN = "Another post already uses this slug.";

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

export const PostEditorMessage = UiSchema.TaggedEnum({
	UpdatedTitle: { value: Schema.String },
	PressedEnterInTitle: {},
	UpdatedSlug: { value: Schema.String },
	UpdatedSummary: { value: Schema.String },
	UpdatedBody: { value: Schema.String },
	PickedHeaderImage: { image: MediaFile },
	RemovedHeaderImage: {},
	UpdatedHeaderImageCaption: { caption: Schema.NullOr(Schema.String) },
	RequestedSave: {},
	ClickedPublish: {},
	ToggledPreview: { pressed: Schema.Boolean },
	ChangedSideBySide: { matches: Schema.Boolean },
	SettledBody: { body: Schema.String },
	RequestedOpenActions: {},
	RequestedCloseActions: {},
	PickedAction: { value: Schema.String },
	SucceededSavePost: { post: AdminPost, publish: Schema.Boolean },
	FailedSavePost: { failure: SaveFailure, slug: Schema.String },
	SucceededPublishPost: {},
	FailedPublishPost: { failure: StatusFailure },
	SucceededUnpublishPost: {},
	FailedUnpublishPost: { failure: StatusFailure },
	ClickedDeletePost: {},
	CancelledDeleteDialog: {},
	SucceededDeletePost: {},
	FailedDeletePost: { failure: StatusFailure },
	BlockedNavigation: { attempt: Router.Attempt },
	CancelledDiscardDialog: {},
	ClickedDiscardChanges: {},
});

export type PostEditorMessage = typeof PostEditorMessage.Type;

const Activity = Schema.Literals([
	"idle",
	"saving",
	"publishing",
	"unpublishing",
	"deleting",
]);

type Activity = typeof Activity.Type;

const PostEditorModel = Schema.Struct({
	draft: Draft,
	// The draft as last loaded or saved: the editor is dirty when they differ.
	baseline: Draft,
	// The version this editor last loaded or saved, in unix seconds. Saves
	// send it, so one made over a newer edit (an agent's, say) fails instead
	// of erasing it. Null for a post not saved yet.
	baseUpdatedAt: Schema.NullOr(Schema.Int),
	// A new post's slug follows its title until the slug is edited by hand.
	slugEdited: Schema.Boolean,
	// Problems show once a save or publish was tried.
	showErrors: Schema.Boolean,
	// The slug the server said another post has, while the field still
	// holds it.
	slugTaken: Schema.NullOr(Schema.String),
	failure: Schema.NullOr(Schema.String),
	activity: Activity,
	// Null until the author toggles it: then it follows the screen's width.
	previewOpen: Schema.NullOr(Schema.Boolean),
	sideBySide: Schema.Boolean,
	// The body the preview shows: the draft's, once typing pauses.
	previewBody: Schema.String,
	actionsOpen: Schema.Boolean,
	confirmingDelete: Schema.Boolean,
	deleteError: Schema.NullOr(Schema.String),
	// The navigation the unsaved-changes guard stopped, while the author
	// decides.
	leaving: Schema.NullOr(Router.Attempt),
	// Set as the editor leaves on its own (after a create or a delete), so
	// the guard lets it go.
	closing: Schema.Boolean,
});

type PostEditorModel = typeof PostEditorModel.Type;

const PostEditorDef = Html.component({
	name: "PostEditor",
	props: Schema.Struct({ post: Schema.NullOr(AdminPost) }),
	model: PostEditorModel,
	message: PostEditorMessage,
	// Nothing the editor was waiting for is still running after Back.
	restore: (model) => ({
		...model,
		activity: "idle" as const,
		actionsOpen: false,
		confirmingDelete: false,
		leaving: null,
		closing: false,
	}),
});

function isDirty(model: PostEditorModel): boolean {
	return !sameDraft(model.draft, model.baseline);
}

function previewShown(model: PostEditorModel): boolean {
	return model.previewOpen ?? model.sideBySide;
}

const focusTitle = HtmlCommand.Focus.make({ ref: TITLE_REF }).pipe(
	Command.asNoop
);

const focusSlug = HtmlCommand.Focus.make({ ref: SLUG_REF }).pipe(
	Command.asNoop
);

// Points at the first problem instead of sending a draft the server
// rejects. Null when the draft can be sent.
const showProblems = PostEditorDef.update(($) => {
	if (titleProblem($.model.draft) !== null) {
		return $.evolve({ showErrors: true }).run(focusTitle);
	}

	return $.evolve({ showErrors: true }).run(focusSlug);
});

function draftIsValid(draft: Draft): boolean {
	return titleProblem(draft) === null && slugProblem(draft) === null;
}

// Saves the draft, then publishes it when `publish` is set: publishing
// unsaved text would publish the old version.
function startSave(publish: boolean) {
	return PostEditorDef.update(($) => {
		const { draft } = $.model;

		return $.evolve({ activity: "saving", failure: null }).run(
			SavePost.make({
				id: $.props.post?.id ?? null,
				draft: toPostDraft(draft),
				baseUpdatedAt: $.model.baseUpdatedAt,
			}).pipe(
				Command.match({
					onSuccess: (post) =>
						PostEditorMessage.SucceededSavePost({ post, publish }),
					onFailure: (failure) =>
						PostEditorMessage.FailedSavePost({ failure, slug: draft.slug }),
				})
			)
		);
	});
}

function publishCommand(id: number) {
	return PublishPost.make({ id }).pipe(
		Command.match({
			onSuccess: () => PostEditorMessage.SucceededPublishPost(),
			onFailure: (failure) => PostEditorMessage.FailedPublishPost({ failure }),
		})
	);
}

const requestedSave = PostEditorDef.update("RequestedSave", ($) => {
	if ($.model.activity !== "idle" || $.model.closing) {
		return $.model;
	}

	if (!draftIsValid($.model.draft)) {
		return $.combine(showProblems);
	}

	return $.combine(startSave(false));
});

const clickedPublish = PostEditorDef.update("ClickedPublish", ($) => {
	const { post } = $.props;

	if (post === null || $.model.activity !== "idle") {
		return $.model;
	}

	if (!draftIsValid($.model.draft)) {
		return $.combine(showProblems);
	}

	if (isDirty($.model)) {
		return $.combine(startSave(true));
	}

	return $.evolve({ activity: "publishing", failure: null }).run(
		publishCommand(post.id)
	);
});

const succeededSavePost = PostEditorDef.update(
	"SucceededSavePost",
	($, { post, publish }) => {
		const saved = $.evolve({
			baseline: toDraft(post),
			baseUpdatedAt: unixSeconds(post.updatedAt),
			showErrors: false,
			slugEdited: true,
			slugTaken: null,
			activity: "idle",
		});

		// A new draft moves to its own URL. The guard would stop that if the
		// author typed during the save, so the editor lets itself go.
		if ($.props.post === null) {
			return saved
				.evolve({ closing: true })
				.run(
					AdminNavigation.AdminPost.replace({ params: { id: post.id } }).pipe(
						Command.asNoop
					)
				);
		}

		return publish
			? saved.evolve({ activity: "publishing" }).run(publishCommand(post.id))
			: saved;
	}
);

const failedSavePost = PostEditorDef.update(
	"FailedSavePost",
	($, { failure, slug }) =>
		Match.valueTags(failure, {
			SlugTaken: () =>
				$.evolve({ activity: "idle", slugTaken: slug }).run(focusSlug),
			PostChanged: () =>
				$.evolve({ activity: "idle", failure: CHANGED_ELSEWHERE }),
			PostIdNotFound: (other) => saveFailed($.model, other),
			UnsupportedMarkdown: (other) => saveFailed($.model, other),
			AccessDenied: (other) => saveFailed($.model, other),
			AdminUnavailable: (other) => saveFailed($.model, other),
		})
);

function saveFailed(
	model: PostEditorModel,
	failure:
		| PostIdNotFound
		| UnsupportedMarkdown
		| AccessDenied
		| AdminUnavailable
): PostEditorModel {
	return UiStruct.evolve(model, {
		activity: "idle",
		failure: `The post didn’t save: ${describeFailure(failure)}. Your text is still here; try saving again.`,
	});
}

const pickedAction = PostEditorDef.update("PickedAction", ($, { value }) => {
	const { post } = $.props;
	const closed = $.evolve({ actionsOpen: false });

	if (post === null) {
		return closed;
	}

	if (value === "unpublish" && $.model.activity === "idle") {
		return closed.evolve({ activity: "unpublishing", failure: null }).run(
			UnpublishPost.make({ id: post.id }).pipe(
				Command.match({
					onSuccess: () => PostEditorMessage.SucceededUnpublishPost(),
					onFailure: (failure) =>
						PostEditorMessage.FailedUnpublishPost({ failure }),
				})
			)
		);
	}

	if (value === "delete") {
		return closed.evolve({ confirmingDelete: true, deleteError: null });
	}

	return closed;
});

const clickedDeletePost = PostEditorDef.update("ClickedDeletePost", ($) => {
	const { post } = $.props;

	if (post === null || $.model.activity === "deleting") {
		return $.model;
	}

	return $.evolve({ activity: "deleting", deleteError: null }).run(
		DeletePost.make({ id: post.id }).pipe(
			Command.match({
				onSuccess: () => PostEditorMessage.SucceededDeletePost(),
				onFailure: (failure) => PostEditorMessage.FailedDeletePost({ failure }),
			})
		)
	);
});

// Discarding puts the draft back and releases the guard in the same
// update, so the navigation it stopped goes through.
const clickedDiscardChanges = PostEditorDef.update(
	"ClickedDiscardChanges",
	($) => {
		const { leaving } = $.model;

		if (leaving === null) {
			return $.model;
		}

		return $.evolve({
			draft: $.model.baseline,
			previewBody: $.model.baseline.body,
			leaving: null,
		}).run(Router.Retry.make({ attempt: leaving }).pipe(Command.asNoop));
	}
);

const updatedTitle = PostEditorDef.update("UpdatedTitle", ($, { value }) => {
	// A title is one line: a pasted line break becomes a space.
	const title = value.replaceAll(LINE_BREAKS, " ");

	return $.evolve({
		draft: UiStruct.evolve({
			title,
			slug: (slug) => ($.model.slugEdited ? slug : slugify(title)),
		}),
	});
});

// ---------------------------------------------------------------------------
// The view
// ---------------------------------------------------------------------------

type H = Html.H<PostEditorMessage>;

function describeStatus(post: AdminPost | null): string {
	if (post === null) {
		return "New draft";
	}

	return post.status === "published" ? "Published" : "Draft";
}

// What the toolbar says while a Command runs. A delete says so in its
// dialog instead.
const RUNNING_TEXT: Partial<Record<Activity, string>> = {
	saving: "Saving…",
	publishing: "Publishing…",
	unpublishing: "Unpublishing…",
};

function describeSaveState(
	post: AdminPost | null,
	dirty: boolean,
	activity: Activity
): string {
	const running = RUNNING_TEXT[activity];

	if (running !== undefined) {
		return running;
	}

	if (dirty) {
		return post?.status === "published"
			? "Unsaved changes. Saving updates the live post."
			: "Unsaved changes";
	}

	return post === null ? "Not saved yet" : "All changes saved";
}

function postActions(post: AdminPost, busy: boolean): ActionMenuItem[] {
	const published = post.status === "published";
	const items: ActionMenuItem[] = [];

	if (published) {
		items.push(
			{
				value: "view",
				label: "View on the blog",
				icon: "arrowSquareOut",
				href: AppRoute.Post.href({ params: { slug: post.slug } }),
			},
			{
				value: "unpublish",
				label: "Unpublish",
				icon: "eyeSlash",
				disabled: busy,
			}
		);
	}

	items.push({
		value: "delete",
		label: "Delete post…",
		icon: "trash",
		destructive: true,
		separatorBefore: published,
	});

	return items;
}

function Toolbar(h: H, model: PostEditorModel, post: AdminPost | null) {
	const busy = model.activity !== "idle";
	const isDraft = post?.status === "draft";

	return h.header
		.class(
			"sticky top-0 z-10 flex h-12 items-center justify-between gap-4 border-b bg-background px-6"
		)
		.children(
			h.p
				.attr("role", "status")
				.class("truncate text-xs text-muted-foreground")
				.children(
					h.span
						.class("font-medium text-foreground")
						.children(describeStatus(post)),
					" · ",
					describeSaveState(post, isDirty(model), model.activity)
				),
			h.div.class("flex shrink-0 items-center gap-1.5").children(
				PressToggle(h, {
					pressed: previewShown(model),
					onToggle: (pressed) => PostEditorMessage.ToggledPreview({ pressed }),
				}).children(Icon(h, "eye"), "Preview"),
				post !== null &&
					ActionMenu(h, {
						key: "post-actions",
						label: "More actions",
						open: model.actionsOpen,
						items: postActions(post, busy),
						onRequestOpen: PostEditorMessage.RequestedOpenActions(),
						onRequestClose: PostEditorMessage.RequestedCloseActions(),
						onPick: (value) => PostEditorMessage.PickedAction({ value }),
					}),
				Button(h, { size: "sm", variant: isDraft ? "outline" : "default" })
					.attr("type", "submit")
					.disabled(busy)
					.children("Save"),
				isDraft &&
					Button(h, { size: "sm" })
						.disabled(busy)
						.on("click", PostEditorMessage.ClickedPublish())
						.children("Publish")
			)
		);
}

// A slug the server said another post has wins over the format rules.
function slugErrorOf(model: PostEditorModel): string | null {
	if (model.slugTaken !== null && model.slugTaken === model.draft.slug) {
		return SLUG_TAKEN;
	}

	return model.showErrors ? slugProblem(model.draft) : null;
}

function Fields(h: H, model: PostEditorModel) {
	const { draft } = model;
	const titleError = model.showErrors ? titleProblem(draft) : null;

	const slugError = slugErrorOf(model);

	return h.div.class("w-full max-w-3xl space-y-8 px-6 py-8").children(
		h.div.children(
			h.textarea
				.ref(TITLE_REF)
				.attrs({
					"aria-label": "Title",
					"aria-invalid": titleError === null ? undefined : "true",
					"aria-describedby": titleError === null ? undefined : TITLE_ERROR_ID,
					placeholder: "Untitled",
					rows: "1",
				})
				.class(
					"field-sizing-content w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-3xl font-bold text-balance outline-none placeholder:text-muted-foreground/60"
				)
				.value(draft.title)
				.on("input", ({ value }) => PostEditorMessage.UpdatedTitle({ value }))
				// A title is one line; Enter shouldn't start a second.
				.on(
					"keydown",
					({ key }) =>
						key === "Enter"
							? PostEditorMessage.PressedEnterInTitle()
							: undefined,
					{ preventDefault: true }
				),
			titleError !== null &&
				h.p
					.attr("id", TITLE_ERROR_ID)
					.class("mt-1 text-xs text-destructive")
					.children(titleError)
		),
		h.div.class("flex w-full flex-col gap-5").children(
			Field(h, slugError !== null).children(
				FieldLabel(h, SLUG_ID).children("Slug"),
				h.div
					.class(
						"relative flex h-8 w-full min-w-0 items-center rounded-none border border-input transition-colors has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-1 has-[input:focus-visible]:ring-ring/50 has-[[aria-invalid=true]]:border-destructive has-[[aria-invalid=true]]:ring-1 has-[[aria-invalid=true]]:ring-destructive/20 dark:bg-input/30"
					)
					.children(
						h.span
							.class(
								"flex h-auto cursor-text items-center py-1.5 pl-2 text-xs font-medium text-muted-foreground select-none"
							)
							.children("/blog/"),
						h.input
							.ref(SLUG_REF)
							.attrs({
								id: SLUG_ID,
								type: "text",
								spellcheck: "false",
								autocapitalize: "off",
								"aria-invalid": slugError === null ? undefined : "true",
								"aria-describedby":
									slugError === null ? undefined : SLUG_ERROR_ID,
							})
							.class(
								"h-full min-w-0 flex-1 rounded-none border-0 bg-transparent py-1 pr-2.5 pl-1.5 text-xs text-foreground outline-none"
							)
							.value(draft.slug)
							.on("input", ({ value }) =>
								PostEditorMessage.UpdatedSlug({ value })
							)
					),
				FieldError(h, SLUG_ERROR_ID, slugError)
			),
			Field(h).children(
				FieldLabel(h, SUMMARY_ID).children("Summary"),
				h.textarea
					.attrs({ id: SUMMARY_ID, rows: "2" })
					.class(textareaClass())
					.value(draft.summary)
					.on("input", ({ value }) =>
						PostEditorMessage.UpdatedSummary({ value })
					),
				FieldDescription(h).children(
					"Shown in the blog list and in link previews."
				)
			),
			HeaderImageField(h, {
				props: {
					image: draft.headerImage,
					caption: draft.headerImageCaption,
				},
				onEmit: {
					PickedImage: ({ image }) =>
						PostEditorMessage.PickedHeaderImage({ image }),
					RemovedImage: () => PostEditorMessage.RemovedHeaderImage(),
					UpdatedCaption: ({ caption }) =>
						PostEditorMessage.UpdatedHeaderImageCaption({ caption }),
				},
			}),
			Field(h).children(
				FieldLabel(h, BODY_ID).children("Body"),
				h.textarea
					.attr("id", BODY_ID)
					.class(textareaClass("writing"), "min-h-[60dvh]")
					.value(draft.body)
					.on("input", ({ value }) => PostEditorMessage.UpdatedBody({ value })),
				FieldDescription(h).children(
					"Markdown. Each ## and ### heading becomes an entry in the table of contents."
				)
			)
		)
	);
}

function Dialogs(h: H, model: PostEditorModel, post: AdminPost | null) {
	return h.div.class("contents").children(
		post !== null &&
			ConfirmDialog(h, {
				key: "delete",
				open: model.confirmingDelete,
				title: `Delete “${post.title}”?`,
				description: [
					post.status === "published" && "It comes off the blog right away. ",
					"This can’t be undone.",
					post.headerImageId !== null &&
						" Its header image stays available for other posts.",
				]
					.filter((part) => part !== false)
					.join(""),
				error: model.deleteError,
				cancelLabel: "Keep post",
				confirmLabel:
					model.activity === "deleting" ? "Deleting…" : "Delete post",
				pending: model.activity === "deleting",
				onCancel: PostEditorMessage.CancelledDeleteDialog(),
				onConfirm: PostEditorMessage.ClickedDeletePost(),
			}),
		ConfirmDialog(h, {
			key: "discard",
			open: model.leaving !== null,
			title: "Discard unsaved changes?",
			description:
				"Leaving now throws away everything you’ve changed since the last save.",
			cancelLabel: "Keep editing",
			confirmLabel: "Discard changes",
			onCancel: PostEditorMessage.CancelledDiscardDialog(),
			onConfirm: PostEditorMessage.ClickedDiscardChanges(),
		})
	);
}

const postEditorView = PostEditorDef.view((h, model) => {
	const { post } = h.props;
	const shown = previewShown(model);
	const { draft } = model;

	return h.form
		.attrs({ novalidate: "", "aria-label": "Edit post" })
		.class("flex min-h-dvh flex-col")
		.on("submit", PostEditorMessage.RequestedSave())
		.children(
			Toolbar(h, model, post),
			model.failure !== null &&
				h.p
					.attr("role", "alert")
					.class(
						"border-b bg-destructive/10 px-6 py-2 text-xs text-destructive"
					)
					.children(model.failure),
			h.div.class("flex-1 xl:grid xl:grid-cols-2").children(
				h.div
					.class(shown ? "min-w-0 max-xl:hidden" : "min-w-0 xl:col-span-2")
					.children(Fields(h, model)),
				shown &&
					h.section
						.attrs({ "aria-label": "Preview", "data-admin-preview": "" })
						.class(
							"min-w-0 px-6 py-8 xl:sticky xl:top-12 xl:h-[calc(100dvh-3rem)] xl:overflow-y-auto xl:border-l"
						)
						.children(
							h.lazy(
								PostPreview,
								"preview",
								draft.title,
								model.previewBody,
								post?.publishedAt ?? null,
								draft.headerImage,
								draft.headerImageCaption
							)
						)
			),
			Dialogs(h, model, post)
		);
});

export const PostEditorNoDeps = PostEditorDef.make({
	init: ($) => {
		const { post } = $.props;
		const draft = post === null ? EMPTY_DRAFT : toDraft(post);

		return {
			draft,
			baseline: draft,
			baseUpdatedAt: post === null ? null : unixSeconds(post.updatedAt),
			slugEdited: post !== null,
			showErrors: false,
			slugTaken: null,
			failure: null,
			activity: "idle",
			previewOpen: null,
			sideBySide: false,
			previewBody: draft.body,
			actionsOpen: false,
			confirmingDelete: false,
			deleteError: null,
			leaving: null,
			closing: false,
		};
	},
	update: {
		UpdatedTitle: updatedTitle,
		PressedEnterInTitle: ($) => $.model,
		UpdatedSlug: ($, { value }) =>
			$.evolve({ slugEdited: true, draft: UiStruct.evolve({ slug: value }) }),
		UpdatedSummary: ($, { value }) =>
			$.evolve({ draft: UiStruct.evolve({ summary: value }) }),
		UpdatedBody: ($, { value }) =>
			$.evolve({ draft: UiStruct.evolve({ body: value }) }),
		PickedHeaderImage: ($, { image }) =>
			$.evolve({ draft: UiStruct.evolve({ headerImage: image }) }),
		RemovedHeaderImage: ($) =>
			$.evolve({
				draft: UiStruct.evolve({ headerImage: null, headerImageCaption: null }),
			}),
		UpdatedHeaderImageCaption: ($, { caption }) =>
			$.evolve({ draft: UiStruct.evolve({ headerImageCaption: caption }) }),
		RequestedSave: requestedSave,
		ClickedPublish: clickedPublish,
		// Opening it shows the body as it is now, without the pause.
		ToggledPreview: ($, { pressed }) =>
			$.evolve({
				previewOpen: pressed,
				previewBody: pressed ? $.model.draft.body : $.model.previewBody,
			}),
		ChangedSideBySide: ($, { matches }) => $.evolve({ sideBySide: matches }),
		SettledBody: ($, { body }) => $.evolve({ previewBody: body }),
		RequestedOpenActions: ($) => $.evolve({ actionsOpen: true }),
		RequestedCloseActions: ($) => $.evolve({ actionsOpen: false }),
		PickedAction: pickedAction,
		SucceededSavePost: succeededSavePost,
		FailedSavePost: failedSavePost,
		SucceededPublishPost: ($) => $.evolve({ activity: "idle" }),
		FailedPublishPost: ($, { failure }) =>
			$.evolve({
				activity: "idle",
				failure: `The post didn’t publish: ${describeFailure(failure)}.`,
			}),
		SucceededUnpublishPost: ($) => $.evolve({ activity: "idle" }),
		FailedUnpublishPost: ($, { failure }) =>
			$.evolve({
				activity: "idle",
				failure: `The post is still live; unpublishing failed: ${describeFailure(failure)}.`,
			}),
		ClickedDeletePost: clickedDeletePost,
		CancelledDeleteDialog: ($) =>
			$.model.activity === "deleting"
				? $.model
				: $.evolve({ confirmingDelete: false }),
		SucceededDeletePost: ($) =>
			$.evolve({
				activity: "idle",
				confirmingDelete: false,
				closing: true,
			}).run(AdminNavigation.Admin.push().pipe(Command.asNoop)),
		FailedDeletePost: ($, { failure }) =>
			$.evolve({
				activity: "idle",
				deleteError: `The post wasn’t deleted: ${describeFailure(failure)}`,
			}),
		BlockedNavigation: ($, { attempt }) => $.evolve({ leaving: attempt }),
		CancelledDiscardDialog: ($) => $.evolve({ leaving: null }),
		ClickedDiscardChanges: clickedDiscardChanges,
	},
	subscriptions: ({ model }) => [
		isDirty(model) &&
			!model.closing &&
			Router.blocked("post-editor", (attempt) =>
				PostEditorMessage.BlockedNavigation({ attempt })
			),
		// Ctrl+S, or Cmd+S on a Mac, saves instead of saving the page.
		HtmlSubscription.shortcuts([
			{
				key: "s",
				ctrl: true,
				whileTyping: true,
				message: PostEditorMessage.RequestedSave(),
			},
			{
				key: "s",
				meta: true,
				whileTyping: true,
				message: PostEditorMessage.RequestedSave(),
			},
		]),
		HtmlSubscription.onMediaQuery(SIDE_BY_SIDE, (matches) =>
			PostEditorMessage.ChangedSideBySide({ matches })
		),
		// Keyed on the body, so each keystroke starts the pause over.
		previewShown(model) &&
			model.previewBody !== model.draft.body &&
			Subscription.make("preview", model.draft.body, (body: string) =>
				Stream.fromEffect(
					Effect.as(
						Effect.sleep(PREVIEW_DELAY),
						PostEditorMessage.SettledBody({ body })
					)
				)
			),
	],
	view: postEditorView,
});

export const PostEditor = PostEditorNoDeps.pipe(
	Component.provide(
		Layer.mergeAll(
			SavePost.layer,
			PublishPost.layer,
			UnpublishPost.layer,
			DeletePost.layer
		)
	)
);
