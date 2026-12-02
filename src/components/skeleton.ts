import type { Html } from "effect/ui/html";

// A pulsing block standing in for content that is still loading.
export function Skeleton<M>(h: Html.H<M>, className: string) {
	return h.div
		.attr("aria-hidden", "true")
		.class("animate-pulse rounded-none bg-muted", className);
}
