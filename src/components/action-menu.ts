import type { Html } from "effect/ui/html";
import { Menu } from "effect/ui/kit";

import { buttonClass } from "@/components/button";
import { Icon } from "@/components/icons";
import type { IconName } from "@/components/icons";
import { sendNothing } from "@/components/kit-events";

// A "More actions" button and its menu: the kit's Menu, styled as the
// shadcn dropdown menu the TanStack admin used. The caller owns whether it
// is open and hears which item was picked.

export interface ActionMenuItem {
	readonly value: string;
	readonly label: string;
	readonly icon: IconName;
	readonly disabled?: boolean | undefined;
	// Red, for an action that destroys something.
	readonly destructive?: boolean | undefined;
	// A link item, opened in a new tab, instead of an action.
	readonly href?: string | undefined;
	// Draws a rule above the item, between groups.
	readonly separatorBefore?: boolean | undefined;
}

export interface ActionMenuOptions<M> {
	readonly key: string;
	// The trigger's accessible name; it shows only an icon.
	readonly label: string;
	readonly open: boolean;
	readonly items: readonly ActionMenuItem[];
	readonly onRequestOpen: M;
	readonly onRequestClose: M;
	readonly onPick: (value: string) => M;
}

// The browser draws a popover with a border, padding, a background and
// `overflow: auto`; the positioner is only a box the popup sits in.
const POSITIONER_CLASS =
	"isolate z-50 m-0 overflow-visible border-0 bg-transparent p-0 outline-none";

const POPUP_CLASS =
	"z-50 max-h-(--available-height) min-w-44 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-none bg-popover p-0 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:overflow-hidden data-closed:fade-out-0 data-closed:zoom-out-95";

const ITEM_CLASS =
	"relative flex cursor-default items-center gap-2 rounded-none px-2 py-2 text-xs text-popover-foreground no-underline outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

const DESTRUCTIVE_CLASS =
	"text-destructive data-highlighted:bg-destructive/10 data-highlighted:text-destructive dark:data-highlighted:bg-destructive/20";

export function ActionMenu<M>(h: Html.H<M>, options: ActionMenuOptions<M>) {
	return Menu(h, {
		key: options.key,
		props: {
			open: options.open,
			items: options.items.map(({ value, label, disabled }) => ({
				value,
				label,
				disabled: disabled === true,
			})),
			align: "end",
			sideOffset: 4,
		},
		onEmit: {
			RequestedOpen: () => options.onRequestOpen,
			RequestedClose: () => options.onRequestClose,
			Picked: ({ value }) => options.onPick(value),
			Highlighted: sendNothing,
			RequestedQuery: sendNothing,
			Settled: sendNothing,
		},
		view: (actionMenu) =>
			h.div.class("contents").children(
				actionMenu
					.trigger({
						element: h.button
							.attrs({ type: "button", "aria-label": options.label })
							.class(buttonClass({ variant: "ghost", size: "icon-sm" })),
					})
					.children(Icon(h, "dotsThree")),
				actionMenu.positioner(h.div.class(POSITIONER_CLASS)).children(
					actionMenu.popup(h.div.class(POPUP_CLASS)).children(
						...options.items.flatMap((item) => {
							const className = [
								ITEM_CLASS,
								item.destructive === true && DESTRUCTIVE_CLASS,
							];

							const row =
								item.href === undefined
									? actionMenu.item({
											element: h.div.class(...className),
											value: item.value,
										})
									: actionMenu.linkItem({
											element: h.a
												.attrs({
													href: item.href,
													target: "_blank",
													rel: "noopener",
												})
												.class(...className),
											value: item.value,
										});

							return [
								item.separatorBefore === true &&
									actionMenu
										.separator(h.div.class("-mx-1 h-px bg-border"))
										.key(`${item.value}-rule`),
								row.children(Icon(h, item.icon), item.label),
							];
						})
					)
				)
			),
	});
}
