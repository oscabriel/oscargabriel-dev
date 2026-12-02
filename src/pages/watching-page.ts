import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Component } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { HoverHand } from "@/components/hover-hand";
import { LinkOut } from "@/components/link-out";
import type { Diary, DiaryEntry } from "@/domain/diary";
import { pageHead } from "@/lib/head";
import { SITE_NAME } from "@/lib/site";
import { GetDiary } from "@/queries/watching";
import { AppRoute } from "@/routes";

const DESCRIPTION =
	"The films Oscar Gabriel has watched lately, with his ratings, from his Letterboxd diary.";

// Poster files are 2:3; the attributes keep the lead from jumping as it loads.
const POSTER_WIDTH = "600";
const POSTER_HEIGHT = "900";

// Watched dates are plain calendar days, so read and print them in UTC.
const longDay = new Intl.DateTimeFormat("en-US", {
	year: "numeric",
	month: "long",
	day: "numeric",
	timeZone: "UTC",
});

const shortDay = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
	timeZone: "UTC",
});

const monthYear = new Intl.DateTimeFormat("en-US", {
	year: "numeric",
	month: "long",
	timeZone: "UTC",
});

// "YYYY-MM-DD" as midnight UTC that day.
function toDate(day: string): Date {
	return new Date(`${day}T00:00:00Z`);
}

// Letterboxd's own notation, half stars out of five. The glyphs are read as
// a picture, so the words go to screen readers instead.
function Rating<M>(h: Html.H<M>, value: number | null) {
	if (value === null) {
		return h.span.class("text-ink-faint italic").children("unrated");
	}

	const whole = Math.floor(value);
	const half = value - whole >= 0.5;
	const label = `${value} stars out of 5`;

	return h.span.attr("title", label).children(
		h.span
			.attr("aria-hidden", "true")
			.class("tracking-wide")
			.children(`${"★".repeat(whole)}${half ? "½" : ""}`),
		h.span.class("sr-only").children(label)
	);
}

function Latest<M>(h: Html.H<M>, entry: DiaryEntry, recent: boolean) {
	return h.section
		.attr("aria-labelledby", "latest")
		.class("mt-10")
		.children(
			h.h2
				.attr("id", "latest")
				.class("text-xs smallcaps text-ink-soft")
				.children(recent ? "Now showing" : "Last watched"),
			h.div.class("mt-4 flex items-start gap-6").children(
				entry.poster !== null &&
					h.figure.class("w-28 shrink-0 md:w-40").children(
						h.img
							.attrs({
								src: entry.poster,
								alt: `Poster for ${entry.title}`,
								width: POSTER_WIDTH,
								height: POSTER_HEIGHT,
								decoding: "async",
							})
							.class("block aspect-2/3 w-full object-cover"),
						h.figcaption
							.class("mt-2 text-xs text-ink-soft")
							.children(
								h.span.class("smallcaps not-italic").children("Plate I"),
								" ",
								h.span.class("italic").children("The poster")
							)
					),
				h.div
					.class("min-w-0")
					.children(
						h.p
							.class("text-3xl leading-tight font-medium text-balance text-ink")
							.children(
								LinkOut(h, entry.url)
									.class("text-ink no-underline hover:underline")
									.children(entry.title)
							),
						entry.year !== null &&
							h.p
								.class("mt-1 text-ink-soft")
								.children(
									String(entry.year),
									entry.rewatch &&
										h.span.class("italic").children(", seen again")
								),
						h.p
							.class("mt-4 text-xl text-ink")
							.children(Rating(h, entry.rating)),
						h.p
							.class("mt-2 text-xs smallcaps text-ink-soft")
							.children(
								"Watched ",
								h.time
									.attr("datetime", entry.watchedOn)
									.children(longDay.format(toDate(entry.watchedOn)))
							)
					)
			)
		);
}

// The diary by month, each film a contents line: title and year, a dotted
// leader, then its rating and day. On phones the rating drops under the title.
function DiaryLine<M>(h: Html.H<M>, entry: DiaryEntry) {
	return h.li
		.key(entry.id)
		.class("border-t border-rule py-3")
		.children(
			h.div.class("md:flex md:items-baseline md:gap-3").children(
				h.p
					.class("min-w-0")
					.children(
						LinkOut(h, entry.url)
							.class(
								"text-lg font-medium text-ink no-underline hover:underline"
							)
							.children(entry.title),
						entry.year !== null &&
							h.span.class("text-ink-soft").children(`, ${entry.year}`),
						entry.rewatch &&
							h.span.class("text-ink-soft italic").children(", seen again")
					),
				h.span
					.attr("aria-hidden", "true")
					.class(
						"mb-1 hidden min-w-6 flex-1 border-b border-dotted border-ink-faint md:block"
					),
				h.p
					.class(
						"mt-1 flex shrink-0 items-baseline gap-4 whitespace-nowrap md:mt-0"
					)
					.children(
						h.span.class("text-ink").children(Rating(h, entry.rating)),
						h.time
							.attr("datetime", entry.watchedOn)
							.class("text-xs smallcaps text-ink-soft")
							.children(shortDay.format(toDate(entry.watchedOn)))
					)
			)
		);
}

// The diary's entries grouped by the month they were watched, newest first
// as the feed has them.
function groupByMonth(
	entries: readonly DiaryEntry[]
): [string, DiaryEntry[]][] {
	const months = new Map<string, DiaryEntry[]>();

	for (const entry of entries) {
		const month = entry.watchedOn.slice(0, 7);
		const group = months.get(month);

		if (group === undefined) {
			months.set(month, [entry]);
		} else {
			group.push(entry);
		}
	}

	return [...months];
}

function DiaryPages<M>(h: Html.H<M>, diary: Diary) {
	const [latest] = diary.entries;

	if (latest === undefined) {
		return h.p
			.class("mt-10 text-ink-soft italic")
			.children(
				diary.available
					? "Nothing watched yet."
					: "The diary can’t be reached just now; it’s kept on Letterboxd."
			);
	}

	return [
		Latest(h, latest, diary.latestIsRecent),
		h.section
			.attr("aria-labelledby", "diary")
			.class("mt-14")
			.children(
				h.h2
					.attr("id", "diary")
					.class("text-2xl font-medium text-ink")
					.children("The diary"),
				groupByMonth(diary.entries).map(([month, entries]) =>
					h.div
						.key(month)
						.class("mt-8")
						.children(
							h.h3
								.class("mb-2 text-xs smallcaps text-ink-soft")
								.children(monthYear.format(toDate(`${month}-01`))),
							h.ol.children(entries.map((entry) => DiaryLine(h, entry)))
						)
				)
			),
		h.p
			.class("mt-16 border-t border-rule pt-6")
			.children(
				LinkOut(h, diary.profile)
					.class("group text-ink no-underline hover:underline")
					.children(
						h.span
							.class("text-xs smallcaps text-ink-soft")
							.children("Turn to "),
						"the whole diary on Letterboxd",
						HoverHand(h)
					)
			),
	];
}

// The lead's poster, preloaded as React did for the TanStack site's <img>.
function latestPosterPreload(
	diary: AsyncResult.AsyncResult<Diary, unknown>
): readonly HtmlHead.Entry[] {
	if (!AsyncResult.isSuccess(diary)) {
		return [];
	}

	const poster = diary.value.entries[0]?.poster ?? null;

	return poster === null
		? []
		: [HtmlHead.link({ rel: "preload", as: "image", href: poster })];
}

// What the author has watched lately, from his Letterboxd diary (RSS,
// cached in KV: src/watching/letterboxd.ts).
export const WatchingPageNoDeps = Html.component({
	name: "WatchingPage",
	model: Schema.Struct({}),
	message: Schema.Never,
	queries: { diary: { query: GetDiary, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	head: ({ queries }) => [
		...pageHead({
			title: `Watching | ${SITE_NAME}`,
			description: DESCRIPTION,
			path: AppRoute.Watching.href(),
		}),
		...latestPosterPreload(queries.diary),
	],
	view: (h) =>
		h.main.class("px-6 py-10 md:px-12 md:pt-10 md:pb-16").children(
			AsyncResult.match(h.queries.diary, {
				onInitial: () => h.div.class("max-w-prose"),
				onFailure: () =>
					h.div
						.class("max-w-prose")
						.children(
							h.h1.class("sr-only").children("Watching"),
							h.p
								.class("text-ink-soft")
								.children("The diary couldn’t be loaded.")
						),
				onSuccess: ({ value: diary }) =>
					h.div
						.class("max-w-prose")
						.children(
							h.h1.class("sr-only").children("Watching"),
							h.p
								.class("justified text-ink-soft")
								.children(
									"What I’ve watched lately and what I made of it, copied from my diary on ",
									LinkOut(h, diary.profile)
										.class(
											"text-ink underline decoration-ink-faint hover:decoration-ink"
										)
										.children("Letterboxd"),
									"."
								),
							DiaryPages(h, diary)
						),
			})
		),
});

export const WatchingPage = WatchingPageNoDeps.pipe(
	Component.provide(GetDiary.layer)
);
