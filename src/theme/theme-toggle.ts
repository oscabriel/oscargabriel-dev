import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { SunMoon } from "@/components/sun-moon";
import { DARK_QUERY, THEME_STORAGE_KEY } from "@/theme/theme-script";

// The inline THEME_SCRIPT (theme-script.ts) sets the class on <html> before
// first paint. This component only reads it back, follows the system while
// no override is stored, and flips it on a click. The class, not the Model,
// is what the page is drawn in, so nothing flashes before hydration.

function readStoredTheme(): "light" | "dark" | null {
	try {
		const value = localStorage.getItem(THEME_STORAGE_KEY);

		return value === "light" || value === "dark" ? value : null;
	} catch {
		return null;
	}
}

function applyDark(dark: boolean): void {
	document.documentElement.classList.toggle("dark", dark);
}

function isDark(): boolean {
	return document.documentElement.classList.contains("dark");
}

export const ThemeToggleMessage = UiSchema.TaggedEnum({
	ChangedSystemTheme: { dark: Schema.Boolean },
	ClickedThemeToggle: {},
	CompletedFollowSystemTheme: { dark: Schema.Boolean },
	CompletedChooseTheme: { dark: Schema.Boolean },
});

export type ThemeToggleMessage = typeof ThemeToggleMessage.Type;

// The system's preference changed, or was first read: the page follows it
// unless the reader chose otherwise. Answers with the theme now shown.
const FollowSystemTheme = Command.make(
	"theme/FollowSystemTheme",
	{ args: { dark: Schema.Boolean } },
	({ dark }) =>
		Effect.sync(() => {
			if (readStoredTheme() === null) {
				applyDark(dark);
			}

			return ThemeToggleMessage.CompletedFollowSystemTheme({ dark: isDark() });
		})
);

// The reader picked a theme. It is stored only while it differs from the
// system's; private windows may refuse storage, and the page still switches.
const ChooseTheme = Command.make(
	"theme/ChooseTheme",
	{ args: { dark: Schema.Boolean } },
	({ dark }) =>
		Effect.sync(() => {
			const system = matchMedia(DARK_QUERY).matches;

			try {
				if (dark === system) {
					localStorage.removeItem(THEME_STORAGE_KEY);
				} else {
					localStorage.setItem(THEME_STORAGE_KEY, dark ? "dark" : "light");
				}
			} catch {
				// No storage: the choice lasts until the page is left.
			}

			applyDark(dark);

			return ThemeToggleMessage.CompletedChooseTheme({ dark });
		})
);

// The sun and moon at the foot of the leaf: the sun's wash shows by day and
// the crescent's by night, and hovering hints at the other. The server can't
// know the theme, so the pressed state and the title wait for the client
// (`dark` is null until then); the washes don't, since the class is set
// before first paint.
export const ThemeToggle = Html.component({
	name: "ThemeToggle",
	model: Schema.Struct({ dark: Schema.NullOr(Schema.Boolean) }),
	message: ThemeToggleMessage,
}).make({
	init: () => ({ dark: null }),
	update: {
		ChangedSystemTheme: ($, { dark }) =>
			$.run(FollowSystemTheme.make({ dark })),
		ClickedThemeToggle: ($) =>
			$.model.dark === null
				? $.model
				: $.run(ChooseTheme.make({ dark: !$.model.dark })),
		CompletedFollowSystemTheme: ($, { dark }) => $.evolve({ dark }),
		CompletedChooseTheme: ($, { dark }) => $.evolve({ dark }),
	},
	// Fires once with the current preference as the client starts, then on
	// every change. Nothing runs on the server.
	subscriptions: () => [
		HtmlSubscription.onMediaQuery(DARK_QUERY, (dark) =>
			ThemeToggleMessage.ChangedSystemTheme({ dark })
		),
	],
	view: (h, { dark }) => {
		// Until the theme is known (the server's render, and the moment before
		// the first message) the button claims no state.
		let title: string | undefined;
		let pressed: "true" | "false" | undefined;

		if (dark !== null) {
			title = dark ? "Read by daylight" : "Read by moonlight";
			pressed = dark ? "true" : "false";
		}

		return h.button
			.attrs({
				type: "button",
				"aria-label": "Dark theme",
				"aria-pressed": pressed,
				title,
			})
			.class(
				"group block w-fit cursor-pointer text-ink transition-colors motion-reduce:transition-none dark:text-ink-soft dark:hover:text-ink dark:focus-visible:text-ink"
			)
			.on("click", ThemeToggleMessage.ClickedThemeToggle())
			.children(SunMoon(h, "h-28 w-fit md:h-40"));
	},
});
