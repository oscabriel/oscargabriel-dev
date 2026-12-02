import type { Html } from "effect/ui/html";
import { Toggle } from "effect/ui/kit";

// A pressed-or-not button, such as the editor's Preview: the kit's Toggle,
// styled as the shadcn toggle (small size) the TanStack admin used.
const TOGGLE_CLASS =
	"group/toggle inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-none bg-transparent px-2.5 text-xs font-medium whitespace-nowrap transition-all outline-none hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-pressed:bg-muted [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

export function PressToggle<M>(
	h: Html.H<M>,
	options: {
		readonly pressed: boolean;
		readonly onToggle: (pressed: boolean) => M;
	}
) {
	return Toggle(h, {
		props: { pressed: options.pressed },
		onToggle: ({ pressed }) => options.onToggle(pressed),
	}).class(TOGGLE_CLASS);
}
