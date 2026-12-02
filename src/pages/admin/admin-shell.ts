import type { Html } from "effect/ui/html";

import { Skeleton } from "@/components/skeleton";

const SKELETON_ROWS = ["a", "b", "c", "d", "e"];

// What the server renders for every admin URL, and what shows while the
// admin's chunk loads: the post list's frame, with placeholder rows. The
// admin itself only ever runs in the browser (admin-page.ts).
export function AdminPending<M>(h: Html.H<M>) {
	return h.div
		.attr("data-admin", "")
		.class("min-h-dvh md:grid md:grid-cols-[17rem_minmax(0,1fr)]")
		.children(
			h.div
				.class(
					"space-y-4 border-b px-4 py-3 md:h-dvh md:border-r md:border-b-0"
				)
				.children(
					Skeleton(h, "h-7 w-full"),
					...SKELETON_ROWS.map((row) =>
						h.div
							.key(row)
							.class("space-y-1.5")
							.children(Skeleton(h, "h-4 w-11/12"), Skeleton(h, "h-3 w-1/3"))
					)
				)
		);
}

// The admin's chunk didn't load (a deploy replaced it, or the network
// dropped): say so instead of leaving the skeleton up.
export function AdminLoadFailed<M>(h: Html.H<M>) {
	return h.main
		.attr("data-admin", "")
		.class("max-w-md p-8")
		.children(
			h.h1.class("text-lg font-semibold").children("The admin didn’t load"),
			h.p
				.class("mt-2 text-sm text-muted-foreground")
				.children("Reload the page to try again.")
		);
}
