import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkOut } from "@/components/link-out";
import type { Project } from "@/domain/project";
import { pageHead } from "@/lib/head";
import { SITE_NAME } from "@/lib/site";
import { ListProjects } from "@/queries/projects";
import { AppRoute } from "@/routes";

const DESCRIPTION =
	"Things Oscar Gabriel has built, each linked to its source.";

// A push is an instant; the month is the one it fell in where the author works.
const monthFormat = new Intl.DateTimeFormat("en-US", {
	year: "numeric",
	month: "short",
	timeZone: "America/Los_Angeles",
});

function ProjectEntry<M>(h: Html.H<M>, project: Project) {
	const { stats, updatedAt } = project;

	return h.li
		.key(project.repoName)
		.class("border-t border-rule py-6 first:border-t-0 first:pt-0")
		.children(
			h.div
				.class("md:flex md:items-baseline md:gap-3")
				.children(
					LinkOut(h, project.liveUrl)
						.class("text-xl font-medium text-ink no-underline hover:underline")
						.children(project.title),
					updatedAt !== null && [
						h.span
							.attr("aria-hidden", "true")
							.class(
								"mb-1 hidden min-w-6 flex-1 border-b border-dotted border-ink-faint md:block"
							),
						h.time
							.attr("datetime", updatedAt.toISOString())
							.class(
								"mt-1 block shrink-0 text-xs smallcaps text-ink-soft md:mt-0 md:inline"
							)
							.children(monthFormat.format(updatedAt)),
					]
				),
			h.p
				.class("mt-2 max-w-[60ch] justified leading-relaxed text-ink-soft")
				.children(project.description),
			h.p
				.class("mt-2 flex gap-5 text-xs smallcaps text-ink-soft")
				.children(
					LinkOut(
						h,
						`https://github.com/${project.repoOwner}/${project.repoName}`
					)
						.class("underline decoration-ink-faint hover:text-ink")
						.children("Source"),
					stats !== null &&
						h.span.children(
							`${stats.stars} ${stats.stars === 1 ? "star" : "stars"}`
						)
				)
		);
}

// The same contents page as the writing, newest push first. The stars come
// from GitHub through the KV cache (src/github/github.ts).
export const ProjectsPageNoDeps = Html.component({
	name: "ProjectsPage",
	model: Schema.Struct({}),
	message: Schema.Never,
	queries: { projects: { query: ListProjects, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	head: () =>
		pageHead({
			title: `Projects | ${SITE_NAME}`,
			description: DESCRIPTION,
			path: AppRoute.Projects.href(),
		}),
	view: (h) =>
		h.main.class("px-6 py-10 md:px-12 md:pt-10 md:pb-16").children(
			h.h1.class("sr-only").children("Projects"),
			AsyncResult.match(h.queries.projects, {
				onInitial: () => null,
				onFailure: () =>
					h.p
						.class("text-ink-soft")
						.children("The projects couldn’t be loaded."),
				onSuccess: ({ value: projects }) =>
					projects.length === 0
						? h.p.class("text-ink-soft").children("Nothing built yet.")
						: h.ol
								.class("max-w-prose")
								.children(projects.map((project) => ProjectEntry(h, project))),
			})
		),
});

export const ProjectsPage = ProjectsPageNoDeps.pipe(
	Component.provide(ListProjects.layer)
);
