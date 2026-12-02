import type { Html } from "effect/ui/html";
import { AlertDialog } from "effect/ui/kit";

import { Button } from "@/components/button";
import { sendNothing } from "@/components/kit-events";

// A question the author answers before going on, such as "Delete this
// post?": the kit's AlertDialog, styled as the shadcn alert dialog the
// TanStack admin used. Cancel is the least destructive answer, so it takes
// focus as the dialog opens. A press outside asks nothing.

export interface ConfirmDialogOptions<M> {
	// Names the instance when a view draws more than one.
	readonly key: string;
	readonly open: boolean;
	readonly title: string;
	readonly description: string;
	// Shown above the buttons when the answer failed, such as a delete that
	// didn't go through.
	readonly error?: string | null | undefined;
	readonly cancelLabel: string;
	readonly confirmLabel: string;
	// While the answer runs: the confirm button is disabled.
	readonly pending?: boolean | undefined;
	// Cancel, Escape and Android's back gesture.
	readonly onCancel: M;
	readonly onConfirm: M;
}

const BACKDROP_CLASS =
	"fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0";

const POPUP_CLASS =
	"fixed top-1/2 left-1/2 z-50 grid w-full max-w-xs -translate-x-1/2 -translate-y-1/2 gap-4 rounded-none bg-popover p-4 text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95";

export function ConfirmDialog<M>(
	h: Html.H<M>,
	options: ConfirmDialogOptions<M>
) {
	const pending = options.pending === true;

	return AlertDialog(h, {
		key: options.key,
		props: { open: options.open },
		onEmit: {
			// Nothing draws a trigger, so nothing asks to open it.
			RequestedOpen: sendNothing,
			RequestedClose: () => options.onCancel,
			Settled: sendNothing,
		},
		// The portal is only there while the dialog is open; the wrapper keeps
		// the view one node either way.
		view: (alertDialog) =>
			h.div
				.class("contents")
				.children(
					alertDialog
						.portal(h.div)
						?.children(
							alertDialog.backdrop(h.div.class(BACKDROP_CLASS)),
							alertDialog
								.popup(h.div.class(POPUP_CLASS))
								.children(
									h.div
										.class(
											"grid gap-1.5 text-center sm:place-items-start sm:text-left"
										)
										.children(
											alertDialog
												.title(h.h2.class("text-sm font-medium"))
												.children(options.title),
											alertDialog
												.description(
													h.p.class(
														"text-xs/relaxed text-balance text-muted-foreground md:text-pretty"
													)
												)
												.children(options.description)
										),
									options.error !== null &&
										options.error !== undefined &&
										h.p
											.attr("role", "alert")
											.class("text-xs text-destructive")
											.children(options.error),
									h.div
										.class(
											"flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"
										)
										.children(
											alertDialog
												.initialFocus(
													alertDialog.close(Button(h, { variant: "outline" }))
												)
												.children(options.cancelLabel),
											Button(h, { variant: "destructive" })
												.disabled(pending)
												.on("click", options.onConfirm)
												.children(options.confirmLabel)
										)
								)
						)
				),
	});
}
