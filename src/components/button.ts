import type { Html } from "effect/ui/html";

// The admin's buttons, styled as the shadcn button the TanStack admin used.
// A button and a link that looks like one share the classes.

export type ButtonVariant = "default" | "outline" | "ghost" | "destructive";

export type ButtonSize = "default" | "sm" | "icon-sm";

const BASE =
	"group/button inline-flex shrink-0 items-center justify-center rounded-none border bg-clip-padding text-xs font-medium whitespace-nowrap no-underline transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

// Each variant sets its own border colour. Class order doesn't decide a
// conflict (Tailwind's stylesheet order does), so BASE can't carry a default
// `border-transparent` for the outline variant to override.
const VARIANTS: Record<ButtonVariant, string> = {
	default:
		"border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
	outline:
		"border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
	ghost:
		"border-transparent hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground data-popup-open:bg-muted dark:hover:bg-muted/50",
	destructive:
		"border-transparent bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
};

const SIZES: Record<ButtonSize, string> = {
	default: "h-8 gap-1.5 px-2.5",
	sm: "h-7 gap-1 px-2.5 [&_svg:not([class*='size-'])]:size-3.5",
	"icon-sm": "size-7",
};

export interface ButtonStyle {
	readonly variant?: ButtonVariant | undefined;
	readonly size?: ButtonSize | undefined;
}

export function buttonClass(style: ButtonStyle = {}): string {
	return `${BASE} ${VARIANTS[style.variant ?? "default"]} ${SIZES[style.size ?? "default"]}`;
}

// A `<button type="button">`; chain `.attr("type", "submit")` for a submit.
export function Button<M>(h: Html.H<M>, style: ButtonStyle = {}) {
	return h.button.attr("type", "button").class(buttonClass(style));
}

// A link drawn as a button, such as "New post".
export function ButtonLink<M>(
	h: Html.H<M>,
	href: string,
	style: ButtonStyle = {}
) {
	return h.a.attr("href", href).class(buttonClass(style));
}
