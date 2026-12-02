import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Posts } from "@/posts/posts";
import { Projects } from "@/projects/projects";
import { PublicContent } from "@/queries/public-content";
import { Letterboxd } from "@/watching/letterboxd";

// PublicContent for the server render: the same services the public API's
// handlers call, in process, so a server-rendered page reads D1 and KV
// directly instead of calling its own /api. Built per request with them
// (src/server/pages.ts).
export const PublicContentLive = Layer.effect(
	PublicContent,
	Effect.gen(function* () {
		const posts = yield* Posts;
		const projects = yield* Projects;
		const letterboxd = yield* Letterboxd;

		return PublicContent.of({
			listPosts: posts.listPublished,
			postBySlug: ({ slug }) => posts.bySlug(slug),
			listProjects: projects.list(),
			diary: letterboxd.diary(),
		});
	})
);
