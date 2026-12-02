import * as ByteSize from "effect/ByteSize";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { FileDrop } from "effect/ui/kit";

import { describeFailure } from "@/admin/failure";
import { PickedImage } from "@/admin/picked-image";
import { Button } from "@/components/button";
import {
	Field,
	FieldDescription,
	FieldLabel,
	FieldLegend,
	FieldSet,
	INPUT_CLASS,
} from "@/components/field";
import { Icon } from "@/components/icons";
import { Skeleton } from "@/components/skeleton";
import { AccessDenied } from "@/domain/access";
import { AdminUnavailable } from "@/domain/admin";
import {
	InvalidUpload,
	MediaFile,
	UnsupportedImage,
	UploadTooLarge,
} from "@/domain/media";
import { mediaPath } from "@/lib/site";
import { ACCEPTED_IMAGE_TYPES, MAX_BODY_BYTES } from "@/media/limits";
import { ListMedia } from "@/queries/admin";
import { AdminContent } from "@/queries/admin-content";

// The editor's header image: the chosen image with its caption, and a
// chooser that uploads a new image (with its alt text) or reuses one from
// the media library.

const TOO_LARGE = "Images must be under 5 MB.";
const NOT_AN_IMAGE = "That file isn’t a PNG, JPEG, GIF, WebP or AVIF image.";

const LIBRARY_PLACEHOLDERS = ["a", "b", "c"];

// One editor is on the page at a time, so fixed ids name its controls.
const FILE_ID = "header-image-file";
const ALT_ID = "header-image-alt";
const CAPTION_ID = "header-image-caption";

export const HeaderImageFieldMessage = UiSchema.TaggedEnum({
	ClickedAddImage: {},
	ClickedChangeImage: {},
	ClickedCloseChooser: {},
	ClickedRemoveImage: {},
	UpdatedCaption: { value: Schema.String },
	UpdatedAlt: { value: Schema.String },
	PickedFile: { file: Schema.instanceOf(File) },
	RejectedFile: {
		reason: Schema.Literals([
			"too-many-files",
			"invalid-type",
			"file-too-large",
		]),
	},
	CompletedHoldPickedImage: { url: Schema.String, name: Schema.String },
	RequestedUpload: {},
	SucceededUploadImage: { image: MediaFile },
	FailedUploadImage: { problem: Schema.String },
	ClickedLibraryImage: { image: MediaFile },
});

export type HeaderImageFieldMessage = typeof HeaderImageFieldMessage.Type;

export const HeaderImageFieldEvents = UiSchema.TaggedEnum({
	PickedImage: { image: MediaFile },
	RemovedImage: {},
	UpdatedCaption: { caption: Schema.NullOr(Schema.String) },
});

// Keeps the chosen file for the upload and hands back its preview URL.
export class HoldPickedImage extends Command.Service<HoldPickedImage>()(
	"admin/HoldPickedImage",
	{
		args: { file: Schema.instanceOf(File) },
		success: HeaderImageFieldMessage,
	}
) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const picked = yield* PickedImage;

			return ({ file }) =>
				picked.hold(file).pipe(
					Effect.map((url) =>
						HeaderImageFieldMessage.CompletedHoldPickedImage({
							url,
							name: file.name,
						})
					)
				);
		})
	);
}

const UploadFailure = Schema.Union([
	UnsupportedImage,
	UploadTooLarge,
	InvalidUpload,
	AccessDenied,
	AdminUnavailable,
]);

const uploadProblem: (failure: typeof UploadFailure.Type) => string =
	Match.type<typeof UploadFailure.Type>().pipe(
		Match.tagsExhaustive({
			UnsupportedImage: () => NOT_AN_IMAGE,
			UploadTooLarge: () => TOO_LARGE,
			InvalidUpload: ({ message }) => `The upload failed: ${message}`,
			AccessDenied: (failure) =>
				`The upload failed: ${describeFailure(failure)}`,
			AdminUnavailable: (failure) =>
				`The upload failed: ${describeFailure(failure)}`,
		})
	);

// Uploads the held file with its alt text. The library refetches, so the
// new image is there to reuse.
export class UploadPickedImage extends Command.Service<UploadPickedImage>()(
	"admin/UploadPickedImage",
	{
		args: { alt: Schema.String },
		success: HeaderImageFieldMessage,
		mode: "queue",
		invalidates: () => [ListMedia],
	}
) {
	static readonly layer = this.toLayer(
		Effect.gen(function* () {
			const picked = yield* PickedImage;
			const content = yield* AdminContent;

			return ({ alt }) =>
				Effect.gen(function* () {
					const file = yield* picked.current;

					if (file === undefined) {
						return HeaderImageFieldMessage.FailedUploadImage({
							problem: "Choose an image file first.",
						});
					}

					return yield* content.uploadImage({ file, alt }).pipe(
						Effect.tap(() => picked.release),
						Effect.match({
							onSuccess: (image) =>
								HeaderImageFieldMessage.SucceededUploadImage({ image }),
							onFailure: (failure) =>
								HeaderImageFieldMessage.FailedUploadImage({
									problem: uploadProblem(failure),
								}),
						})
					);
				});
		})
	);
}

const rejection: Record<
	(typeof HeaderImageFieldMessage.cases.RejectedFile.Type)["reason"],
	string
> = {
	"too-many-files": "Choose one image.",
	"invalid-type": NOT_AN_IMAGE,
	"file-too-large": TOO_LARGE,
};

const HeaderImageFieldModel = Schema.Struct({
	choosing: Schema.Boolean,
	alt: Schema.String,
	// The chosen file's local preview and name, until it uploads.
	picked: Schema.NullOr(
		Schema.Struct({ url: Schema.String, name: Schema.String })
	),
	problem: Schema.NullOr(Schema.String),
	uploading: Schema.Boolean,
});

type HeaderImageFieldModel = typeof HeaderImageFieldModel.Type;

const HeaderImageFieldDef = Html.component({
	name: "HeaderImageField",
	props: Schema.Struct({
		image: Schema.NullOr(MediaFile),
		caption: Schema.NullOr(Schema.String),
	}),
	model: HeaderImageFieldModel,
	message: HeaderImageFieldMessage,
	events: HeaderImageFieldEvents,
	queries: {
		// Read only while the chooser is open.
		library: {
			query: ListMedia,
			args: ({ model }) => (model.choosing ? {} : undefined),
		},
	},
	// The held file doesn't outlive the page, so neither does its preview.
	restore: (model) => ({
		...model,
		picked: null,
		problem: null,
		uploading: false,
	}),
});

const closeChooser = HeaderImageFieldDef.update(($) =>
	$.evolve({ choosing: false, alt: "", picked: null, problem: null })
);

// Checked here first so a mistake shows before anything is sent.
const requestedUpload = HeaderImageFieldDef.update("RequestedUpload", ($) => {
	if ($.model.uploading) {
		return $.model;
	}

	if ($.model.picked === null) {
		return $.evolve({ problem: "Choose an image file first." });
	}

	const alt = $.model.alt.trim();

	if (alt === "") {
		return $.evolve({ problem: "Add alt text describing the image." });
	}

	return $.evolve({ problem: null, uploading: true }).run(
		UploadPickedImage.make({ alt })
	);
});

function Library(
	h: Html.H<HeaderImageFieldMessage>,
	library: AsyncResult.AsyncResult<
		readonly MediaFile[],
		AccessDenied | AdminUnavailable
	>,
	selectedId: number | null
) {
	return AsyncResult.match(library, {
		onInitial: () =>
			h.div
				.class("grid grid-cols-3 gap-2")
				.children(
					...LIBRARY_PLACEHOLDERS.map((placeholder) =>
						Skeleton(h, "aspect-video").key(placeholder)
					)
				),
		onFailure: ({ cause }) =>
			h.p
				.attr("role", "alert")
				.class("text-xs text-destructive")
				.children(`Your images didn’t load: ${failureText(cause)}`),
		onSuccess: ({ value: files }) =>
			files.length === 0
				? h.p
						.class("text-xs text-muted-foreground")
						.children(
							"Nothing uploaded yet. Images you upload show up here to reuse."
						)
				: h.ul.class("m-0 grid list-none grid-cols-3 gap-2 p-0").children(
						...files.map((file) =>
							h.li.key(String(file.id)).children(
								h.button
									.attrs({
										type: "button",
										"aria-pressed": file.id === selectedId ? "true" : "false",
									})
									.class(
										"block w-full ring-offset-2 ring-offset-background outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-foreground"
									)
									.on(
										"click",
										HeaderImageFieldMessage.ClickedLibraryImage({ image: file })
									)
									.children(
										h.img
											.attrs({
												src: mediaPath(file.key),
												alt: file.alt ?? file.key,
												loading: "lazy",
											})
											.class("aspect-video w-full object-cover")
									)
							)
						)
					),
	});
}

// The library's failure, in words: the admin's own errors carry them.
function failureText(
	cause: Cause.Cause<AccessDenied | AdminUnavailable>
): string {
	const failure = Cause.findErrorOption(cause);

	return Option.isSome(failure)
		? describeFailure(failure.value)
		: "something went wrong";
}

function Upload(
	h: Html.H<HeaderImageFieldMessage>,
	model: HeaderImageFieldModel
) {
	return h.div.class("space-y-3").children(
		h.p.class("text-xs font-medium").children("Upload a new image"),
		h.div.class("flex gap-3").children(
			model.picked !== null &&
				h.img
					.attrs({ src: model.picked.url, alt: "" })
					.class("aspect-video w-32 shrink-0 object-cover"),
			h.div.class("min-w-0 flex-1 space-y-3").children(
				FileDrop(h, {
					props: {
						accept: ACCEPTED_IMAGE_TYPES.split(","),
						maxSize: ByteSize.bytes(MAX_BODY_BYTES),
					},
					onEmit: {
						Picked: ({ files }) => {
							const [file] = files;

							return file === undefined
								? undefined
								: HeaderImageFieldMessage.PickedFile({ file });
						},
						Rejected: ({ reason }) =>
							HeaderImageFieldMessage.RejectedFile({ reason }),
					},
					view: (fileDrop) =>
						Field(h).children(
							FieldLabel(h, FILE_ID).children("Image file"),
							fileDrop
								.root(
									h.div.class(
										"flex flex-wrap items-center gap-2 border border-dashed border-input px-2.5 py-2 text-xs text-muted-foreground data-drag-over:border-ring data-drag-over:bg-muted"
									)
								)
								.children(
									fileDrop
										.trigger(
											Button(h, { variant: "outline", size: "sm" }).attr(
												"id",
												FILE_ID
											)
										)
										.children(
											model.picked === null ? "Choose a file" : "Choose another"
										),
									h.span
										.class("min-w-0 truncate")
										.children(model.picked?.name ?? "or drop one here")
								),
							FieldDescription(h).children(
								"PNG, JPEG, GIF, WebP or AVIF, under 5 MB."
							)
						),
				}),
				Field(h).children(
					FieldLabel(h, ALT_ID).children("Alt text"),
					h.input
						.attrs({ id: ALT_ID, type: "text" })
						.class(INPUT_CLASS)
						.value(model.alt)
						.on("input", ({ value }) =>
							HeaderImageFieldMessage.UpdatedAlt({ value })
						)
						// Enter here means upload, not save the whole post.
						.on(
							"keydown",
							({ key }) =>
								key === "Enter"
									? HeaderImageFieldMessage.RequestedUpload()
									: undefined,
							{ preventDefault: true }
						),
					FieldDescription(h).children(
						"What the image shows, for people who can’t see it."
					)
				)
			)
		),
		model.problem !== null &&
			h.p
				.attr("role", "alert")
				.class("text-xs text-destructive")
				.children(model.problem),
		Button(h, { size: "sm" })
			.disabled(model.uploading)
			.on("click", HeaderImageFieldMessage.RequestedUpload())
			.children(
				Icon(h, "uploadSimple"),
				model.uploading ? "Uploading…" : "Upload and use"
			)
	);
}

const headerImageFieldView = HeaderImageFieldDef.view((h, model) => {
	const { image, caption } = h.props;

	return FieldSet(h).children(
		FieldLegend(h).children("Header image"),
		image !== null &&
			h.div.class("space-y-3").children(
				h.img
					.attrs({ src: mediaPath(image.key), alt: image.alt ?? "" })
					.class("aspect-video w-full max-w-sm object-cover"),
				image.alt !== null &&
					h.p
						.class("max-w-sm text-xs text-muted-foreground")
						.children(`Alt text: ${image.alt}`),
				h.div.class("flex gap-2").children(
					Button(h, { variant: "outline", size: "sm" })
						.attr("aria-expanded", model.choosing ? "true" : "false")
						.on("click", HeaderImageFieldMessage.ClickedChangeImage())
						.children("Change image"),
					Button(h, { variant: "ghost", size: "sm" })
						.on("click", HeaderImageFieldMessage.ClickedRemoveImage())
						.children("Remove")
				),
				Field(h).children(
					FieldLabel(h, CAPTION_ID).children("Caption"),
					h.input
						.attrs({ id: CAPTION_ID, type: "text" })
						.class(INPUT_CLASS)
						.value(caption ?? "")
						.on("input", ({ value }) =>
							HeaderImageFieldMessage.UpdatedCaption({ value })
						),
					FieldDescription(h).children(
						"Optional. Shown in italics under the image."
					)
				)
			),
		image === null &&
			!model.choosing &&
			Button(h, { variant: "outline", size: "sm" })
				.class("self-start")
				.on("click", HeaderImageFieldMessage.ClickedAddImage())
				.children(Icon(h, "image"), "Add a header image"),
		model.choosing &&
			h.div
				.class("space-y-6 border p-4")
				.children(
					h.div
						.class("flex items-center justify-between gap-2")
						.children(
							h.p
								.class("text-sm font-medium")
								.children("Choose a header image"),
							Button(h, { variant: "ghost", size: "icon-sm" })
								.attr("aria-label", "Close")
								.on("click", HeaderImageFieldMessage.ClickedCloseChooser())
								.children(Icon(h, "x"))
						),
					Upload(h, model),
					h.div
						.class("space-y-3")
						.children(
							h.p
								.class("text-xs font-medium")
								.children("Or reuse one you’ve uploaded"),
							Library(h, h.queries.library, image?.id ?? null)
						)
				)
	);
});

export const HeaderImageFieldNoDeps = HeaderImageFieldDef.make({
	init: () => ({
		choosing: false,
		alt: "",
		picked: null,
		problem: null,
		uploading: false,
	}),
	update: {
		ClickedAddImage: ($) => $.evolve({ choosing: true }),
		ClickedChangeImage: ($) =>
			$.model.choosing ? $.combine(closeChooser) : $.evolve({ choosing: true }),
		ClickedCloseChooser: closeChooser,
		ClickedRemoveImage: ($) =>
			$.combine(closeChooser)
				.emit(HeaderImageFieldEvents.RemovedImage())
				.emit(HeaderImageFieldEvents.UpdatedCaption({ caption: null })),
		UpdatedCaption: ($, { value }) =>
			$.emit(
				HeaderImageFieldEvents.UpdatedCaption({
					caption: value === "" ? null : value,
				})
			),
		UpdatedAlt: ($, { value }) => $.evolve({ alt: value }),
		PickedFile: ($, { file }) =>
			$.evolve({ problem: null }).run(HoldPickedImage.make({ file })),
		RejectedFile: ($, { reason }) => $.evolve({ problem: rejection[reason] }),
		CompletedHoldPickedImage: ($, { url, name }) =>
			$.evolve({ picked: { url, name } }),
		RequestedUpload: requestedUpload,
		SucceededUploadImage: ($, { image }) =>
			$.combine(closeChooser)
				.evolve({ uploading: false })
				.emit(HeaderImageFieldEvents.PickedImage({ image })),
		FailedUploadImage: ($, { problem }) =>
			$.evolve({ problem, uploading: false }),
		ClickedLibraryImage: ($, { image }) =>
			$.combine(closeChooser).emit(
				HeaderImageFieldEvents.PickedImage({ image })
			),
	},
	view: headerImageFieldView,
});

// The picked file lives as long as the field does.
export const HeaderImageField = HeaderImageFieldNoDeps.pipe(
	Component.provide(
		Layer.mergeAll(
			HoldPickedImage.layer,
			UploadPickedImage.layer,
			ListMedia.layer
		).pipe(Layer.provide(PickedImage.layer))
	)
);
