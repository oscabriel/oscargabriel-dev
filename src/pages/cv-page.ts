import * as Schema from "effect/Schema";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkOut } from "@/components/link-out";
import { CV_EDUCATION, CV_EXPERIENCE } from "@/cv/cv";
import type { Employer, Role, Schooling } from "@/cv/cv";
import { pageHead } from "@/lib/head";
import { SITE_NAME } from "@/lib/site";
import { AppRoute } from "@/routes";

const DESCRIPTION =
	"Oscar Gabriel’s curriculum vitae: experience in operations, analysis and tooling, from a trading card warehouse to a coffee roastery’s packaging line, and education.";

const monthFormat = new Intl.DateTimeFormat("en-US", {
	year: "numeric",
	month: "short",
	timeZone: "UTC",
});

// A "YYYY-MM" month as "Jan 2023", in a <time>.
function Month<M>(h: Html.H<M>, value: string) {
	return h.time
		.attr("datetime", value)
		.children(monthFormat.format(new Date(`${value}-01T00:00:00Z`)));
}

// A title, a dotted leader, and its dates: the contents-page line.
function EntryLine<M, C extends View.Children<M>>(
	h: Html.H<M>,
	options: {
		readonly children: C;
		readonly start: string | undefined;
		readonly end: string;
	}
) {
	return h.div
		.class("md:flex md:items-baseline md:gap-3")
		.children(
			options.children,
			h.span
				.attr("aria-hidden", "true")
				.class(
					"mb-1 hidden min-w-6 flex-1 border-b border-dotted border-ink-faint md:block"
				),
			h.span
				.class(
					"mt-1 block shrink-0 text-xs smallcaps whitespace-nowrap text-ink-soft md:mt-0 md:inline"
				)
				.children(
					options.start !== undefined && [Month(h, options.start), " – "],
					Month(h, options.end)
				)
		);
}

function RoleEntry<M>(h: Html.H<M>, role: Role) {
	return h.div
		.key(role.title)
		.class("mt-5")
		.children(
			EntryLine(h, {
				start: role.start,
				end: role.end,
				children: [h.h4.class("text-lg text-ink italic").children(role.title)],
			}),
			role.place !== undefined &&
				h.p.class("text-sm text-ink-soft italic").children(role.place),
			role.summary !== undefined &&
				h.p
					.class("mt-2 justified text-sm leading-relaxed text-ink-soft")
					.children(role.summary)
		);
}

// One employer: its name heads the entry and each role gets its own dated
// line beneath, however many there are.
function EmployerEntry<M>(h: Html.H<M>, employer: Employer) {
	return h.li
		.key(employer.name)
		.class("border-t border-rule py-6")
		.children(
			h.h3.class("text-xl font-medium text-ink").children(employer.name),
			employer.place !== undefined &&
				h.p.class("text-sm text-ink-soft italic").children(employer.place),
			employer.roles.map((role) => RoleEntry(h, role))
		);
}

function SchoolEntry<M>(h: Html.H<M>, school: Schooling) {
	const { credential, href } = school;

	return h.li
		.key(school.name)
		.class("border-t border-rule py-6")
		.children(
			EntryLine(h, {
				start: school.start,
				end: school.end,
				children: [
					h.h3.class("text-xl font-medium text-ink").children(school.name),
				],
			}),
			credential !== undefined &&
				h.p
					.class("text-ink italic")
					.children(
						href === undefined
							? credential
							: LinkOut(h, href)
									.class("underline decoration-ink-faint hover:decoration-ink")
									.children(credential)
					),
			school.detail !== undefined &&
				h.p
					.class("mt-1 justified text-sm leading-relaxed text-ink-soft")
					.children(school.detail)
		);
}

function Section<M, C extends View.Children<M>>(
	h: Html.H<M>,
	options: { readonly id: string; readonly title: string; readonly children: C }
) {
	return h.section
		.attr("aria-labelledby", options.id)
		.class("mt-14 first-of-type:mt-0")
		.children(
			h.h2
				.attr("id", options.id)
				.class("mb-4 text-2xl font-medium text-ink")
				.children(options.title),
			options.children
		);
}

// The CV: experience, then education, each entry a contents line.
export const CvPage = Html.component({
	name: "CvPage",
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	head: () =>
		pageHead({
			title: `CV | ${SITE_NAME}`,
			description: DESCRIPTION,
			path: AppRoute.Cv.href(),
		}),
	view: (h) =>
		h.main.class("px-6 py-10 md:px-12 md:pt-10 md:pb-16").children(
			h.div.class("max-w-prose").children(
				h.h1.class("sr-only").children("Curriculum Vitae"),
				Section(h, {
					id: "experience",
					title: "Experience",
					children: [
						h.ol.children(
							CV_EXPERIENCE.map((employer) => EmployerEntry(h, employer))
						),
					],
				}),
				Section(h, {
					id: "education",
					title: "Education",
					children: [
						h.ol.children(CV_EDUCATION.map((school) => SchoolEntry(h, school))),
					],
				})
			)
		),
});
