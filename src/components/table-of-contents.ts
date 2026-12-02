import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Component, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { TocEntry } from "@/domain/post";

// A post's sections: each h2 with the h3s under it. Two lists show them.
// The leaf's thumb index (from md) keeps the reader's place with a manicule
// that glides between entries; the phone's list, folded in a <details> at
// the top of the post, keeps no place. Both start with every section folded
// to its h2.

interface TocSection {
	readonly entry: TocEntry;
	readonly children: readonly TocEntry[];
}

// Nests each h3 under the h2 before it. Deeper headings, and an h3 before
// the first h2, stay out of the list.
export function groupSections(toc: readonly TocEntry[]): TocSection[] {
	const sections: { entry: TocEntry; children: TocEntry[] }[] = [];

	for (const entry of toc) {
		if (entry.level === 2) {
			sections.push({ entry, children: [] });
		} else if (entry.level === 3) {
			sections.at(-1)?.children.push(entry);
		}
	}

	return sections;
}

// A folded section answers for its hidden h3s: the reader's place falls back
// to the h2 that holds them.
export function visibleId(
	id: string | null,
	sections: readonly TocSection[],
	open: readonly string[]
): string | null {
	if (id === null) {
		return null;
	}

	const holder = sections.find(({ children }) =>
		children.some((child) => child.id === id)
	);

	return holder === undefined || open.includes(holder.entry.id)
		? id
		: holder.entry.id;
}

function toggled(open: readonly string[], id: string): readonly string[] {
	return open.includes(id) ? open.filter((each) => each !== id) : [...open, id];
}

// Phosphor's CaretRight (regular), inline: the toggle that unfolds a
// section's h3s, turned a quarter down while they show.
const CARET_PATH =
	"M181.66,133.66l-80,80a8,8,0,0,1-11.32-11.32L164.69,128,90.34,53.66a8,8,0,0,1,11.32-11.32l80,80A8,8,0,0,1,181.66,133.66Z";

function Caret<M>(h: Html.H<M>, expanded: boolean) {
	return h.svg
		.attrs({
			xmlns: "http://www.w3.org/2000/svg",
			width: "1em",
			height: "1em",
			fill: "currentColor",
			viewBox: "0 0 256 256",
			"aria-hidden": "true",
		})
		.class(
			"size-3 transition-transform duration-200 ease-out motion-reduce:transition-none",
			expanded && "rotate-90"
		)
		.children(h.path.attr("d", CARET_PATH));
}

function TocLink<M>(h: Html.H<M>, entry: TocEntry, active: boolean) {
	return h.a
		.attrs({
			href: `#${entry.id}`,
			"aria-current": active ? "location" : undefined,
		})
		.class("block min-w-0 py-1 text-ink")
		.children(entry.text);
}

// One h2 and, once unfolded, the h3s beneath it. `idPrefix` keeps the
// leaf's list and the phone's apart, since both can be in the page at once.
function SectionItem<M>(
	h: Html.H<M>,
	options: {
		readonly section: TocSection;
		readonly expanded: boolean;
		readonly activeId: string | null;
		readonly idPrefix: string;
		readonly onToggle: M;
	}
) {
	const { section, expanded, activeId, idPrefix } = options;
	const { entry, children } = section;
	const listId = `${idPrefix}-${entry.id}`;
	const hasChildren = children.length > 0;

	return h.li.key(entry.id).children(
		h.div.class("flex items-baseline gap-1").children(
			TocLink(h, entry, entry.id === activeId),
			hasChildren &&
				h.button
					.attrs({
						type: "button",
						"aria-expanded": expanded ? "true" : "false",
						"aria-controls": listId,
						"aria-label": `Subsections of ${entry.text}`,
					})
					.class(
						"shrink-0 cursor-pointer self-center p-1.5 text-ink-faint transition-colors hover:text-ink"
					)
					.on("click", options.onToggle)
					.children(Caret(h, expanded))
		),
		hasChildren &&
			h.ul
				.attrs({ id: listId, hidden: expanded ? undefined : "" })
				.class("pl-4")
				.children(
					children.map((child) =>
						h.li
							.key(child.id)
							.children(TocLink(h, child, child.id === activeId))
					)
				)
	);
}

const TocProps = Schema.Struct({ toc: Schema.Array(TocEntry) });

export const FoldedSectionsMessage = UiSchema.TaggedEnum({
	ClickedSectionToggle: { id: Schema.String },
});

export type FoldedSectionsMessage = typeof FoldedSectionsMessage.Type;

// The phone's sections list, folded the same way but with no place kept.
export const FoldedSections = Html.component({
	name: "FoldedSections",
	props: TocProps,
	model: Schema.Struct({ open: Schema.Array(Schema.String) }),
	message: FoldedSectionsMessage,
}).make({
	init: () => ({ open: [] }),
	update: {
		ClickedSectionToggle: ($, { id }) =>
			$.evolve({ open: (open) => toggled(open, id) }),
	},
	view: (h, model) =>
		h.ul.class("mt-3 text-sm leading-snug").children(
			groupSections(h.props.toc).map((section) =>
				SectionItem(h, {
					section,
					expanded: model.open.includes(section.entry.id),
					activeId: null,
					idPrefix: "toc-folded",
					onToggle: FoldedSectionsMessage.ClickedSectionToggle({
						id: section.entry.id,
					}),
				})
			)
		),
});

// The reader's place: the last heading above a line a quarter of the way
// down the viewport, or the last heading once the page can't scroll further.
// Read from the document the index is in.
function headingInView(
	document: Document,
	view: Window,
	ids: readonly string[]
): string | null {
	const { scrollHeight } = document.documentElement;

	if (Math.ceil(view.scrollY + view.innerHeight) >= scrollHeight) {
		return Option.getOrNull(Arr.last(ids));
	}

	const line = view.innerHeight / 4;
	let current: string | null = null;

	for (const id of ids) {
		const heading = document.querySelector(`#${id}`);

		if (heading === null) {
			continue;
		}

		if (heading.getBoundingClientRect().top > line) {
			break;
		}

		current = id;
	}

	return current;
}

// Follows the reader's place from the window's scroll and size, starting
// with where the page already is. The index is keyed by its post, so the
// headings it watches are fixed for the life of the element.
export const FollowReader = Mount.makeStream(
	"FollowReader",
	{ args: { ids: Schema.Array(Schema.String) } },
	(nav: HTMLElement, { ids }) => {
		const document = nav.ownerDocument;
		const view = document.defaultView;

		if (view === null) {
			return Stream.empty;
		}

		return Stream.merge(
			Stream.fromEventListener(view, "scroll", { passive: true }),
			Stream.fromEventListener(view, "resize")
		).pipe(
			Stream.prepend([undefined]),
			Stream.map(() => headingInView(document, view, ids)),
			Stream.changes
		);
	}
);

// The headings the index can point at: the h2s and h3s it lists.
function watchedIds(toc: readonly TocEntry[]): string[] {
	return toc.flatMap((entry) => (entry.level <= 3 ? [entry.id] : []));
}

export const ThumbIndexMessage = UiSchema.TaggedEnum({
	ClickedSectionToggle: { id: Schema.String },
	ChangedSection: { current: Schema.NullOr(Schema.String) },
});

export type ThumbIndexMessage = typeof ThumbIndexMessage.Type;

const LIST_SELECTOR = "[data-sections]";

// The section list beside the manicule.
function listBeside(mark: HTMLElement): HTMLElement | null {
	return mark.parentElement?.querySelector<HTMLElement>(LIST_SELECTOR) ?? null;
}

// Moves the manicule to the active entry's row, or hides it when no entry
// is active or the active one is folded away.
function placeManicule(mark: HTMLElement, activeId: string | null): void {
	const list = listBeside(mark);

	if (list === null) {
		return;
	}

	const link =
		activeId === null
			? null
			: list.querySelector<HTMLElement>(`a[href="#${CSS.escape(activeId)}"]`);

	if (link === null) {
		mark.style.opacity = "0";

		return;
	}

	mark.style.transform = `translateY(${link.offsetTop - list.offsetTop}px)`;
	mark.style.opacity = "1";
}

// Fires whenever the list changes size: unfolding a section above the
// manicule moves its row down.
function resized(mark: HTMLElement): Stream.Stream<undefined> {
	return Stream.callback<undefined>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const observer = new ResizeObserver(() => {
					Queue.offerUnsafe(queue, undefined);
				});

				const list = listBeside(mark);

				if (list !== null) {
					observer.observe(list);
				}

				return observer;
			}),
			(observer) =>
				Effect.sync(() => {
					observer.disconnect();
				})
		)
	);
}

// One manicule for the whole index. It glides to the active entry rather
// than blinking on and off per row: the position is measured, so it is set
// on the element here rather than in the view.
const GlideManicule = Mount.makeStream(
	"GlideManicule",
	{ args: { activeId: Schema.NullOr(Schema.String) } },
	(mark: HTMLElement, { activeId }, changes) =>
		Stream.merge(
			changes.pipe(Stream.map((args) => Option.some(args.activeId))),
			resized(mark).pipe(Stream.map(() => Option.none<string | null>()))
		).pipe(
			Stream.mapAccum(
				() => activeId,
				(latest, change) => {
					const next = Option.getOrElse(change, () => latest);

					return [next, [next]] as const;
				}
			),
			Stream.tap((current) =>
				Effect.sync(() => {
					placeManicule(mark, current);
				})
			),
			Stream.map(() => Component.noop)
		)
);

// The open post's sections, set into the leaf beneath the site tabs. The
// manicule points at the section under the reader's eye.
export const ThumbIndex = Html.component({
	name: "ThumbIndex",
	props: TocProps,
	model: Schema.Struct({
		open: Schema.Array(Schema.String),
		current: Schema.NullOr(Schema.String),
	}),
	message: ThumbIndexMessage,
	// The place is the window's, read again on every mount.
	restore: (model) => ({ ...model, current: null }),
}).make({
	init: () => ({ open: [], current: null }),
	update: {
		ClickedSectionToggle: ($, { id }) =>
			$.evolve({ open: (open) => toggled(open, id) }),
		ChangedSection: ($, { current }) => $.evolve({ current }),
	},
	view: (h, model) => {
		const sections = groupSections(h.props.toc);
		const activeId = visibleId(model.current, sections, model.open);

		return h.nav
			.attr("aria-labelledby", "toc-label")
			.class(
				"relative mt-8 border-t border-dashed border-rule px-6 pt-5 text-sm leading-snug"
			)
			.onMount(
				FollowReader({ ids: watchedIds(h.props.toc) }).pipe(
					Mount.map((current) => ThumbIndexMessage.ChangedSection({ current }))
				)
			)
			.children(
				h.p
					.attr("id", "toc-label")
					.class("mb-3 text-xs smallcaps text-ink")
					.children("In this post"),
				h.span
					.attrs({ "aria-hidden": "true", "data-manicule": "" })
					.class("absolute py-1 opacity-0 transition-all duration-300 ease-out")
					.onMount(GlideManicule({ activeId }))
					.children("☞"),
				h.ul
					.attr("data-sections", "")
					.class("pl-6")
					.children(
						sections.map((section) =>
							SectionItem(h, {
								section,
								expanded: model.open.includes(section.entry.id),
								activeId,
								idPrefix: "toc-leaf",
								onToggle: ThumbIndexMessage.ClickedSectionToggle({
									id: section.entry.id,
								}),
							})
						)
					)
			);
	},
});
