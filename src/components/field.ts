import type { Html } from "effect/ui/html";

// The admin's form fields, styled as the shadcn field, input and textarea
// the TanStack admin used. Ids are passed in: the editor has one of each
// field on the page, so a fixed id names it.

export const INPUT_CLASS =
	"h-8 w-full min-w-0 rounded-none border border-input bg-transparent px-2.5 py-1 text-xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-1 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40";

const TEXTAREA_BASE =
	"flex field-sizing-content min-h-16 w-full rounded-none border border-input bg-transparent transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-1 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40";

// `writing` is for long-form drafting, like a post body: larger text and
// looser lines.
export function textareaClass(variant: "default" | "writing" = "default") {
	return variant === "writing"
		? `${TEXTAREA_BASE} px-3 py-3 text-sm leading-normal`
		: `${TEXTAREA_BASE} px-2.5 py-2 text-xs`;
}

// A label, its control, a description and an error, stacked.
export function Field<M>(h: Html.H<M>, invalid = false) {
	return h.div
		.attr("role", "group")
		.class(
			"group/field flex w-full flex-col gap-2",
			invalid && "text-destructive"
		);
}

export function FieldLabel<M>(h: Html.H<M>, forId: string) {
	return h.label
		.attr("for", forId)
		.class("flex w-fit items-center gap-2 text-xs leading-snug select-none");
}

export function FieldDescription<M>(h: Html.H<M>, id?: string) {
	return h.p
		.attr("id", id)
		.class(
			"text-left text-xs/relaxed leading-normal font-normal text-muted-foreground"
		);
}

// The field's problem, announced as it appears. Nothing while there's none.
export function FieldError<M>(
	h: Html.H<M>,
	id: string,
	message: string | null | undefined
) {
	if (message === null || message === undefined) {
		return null;
	}

	return h.p
		.attrs({ id, role: "alert" })
		.class("text-xs font-normal text-destructive")
		.children(message);
}

// A group of fields under a legend, such as the header image.
export function FieldSet<M>(h: Html.H<M>) {
	return h.fieldset.class("m-0 flex min-w-0 flex-col gap-4 border-0 p-0");
}

export function FieldLegend<M>(h: Html.H<M>) {
	return h.legend.class("mb-2.5 p-0 text-xs font-medium");
}
