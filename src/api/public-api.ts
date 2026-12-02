import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
// The public JSON API under /api: what the blog, projects and watching pages
// read. Shared by the server (src/server), the browser and tests, so it holds
// Schemas only.
import * as Schema from "effect/Schema";

import { Diary } from "@/domain/diary";
import { PostNotFound, PostSummary, PublishedPost } from "@/domain/post";
import { Project } from "@/domain/project";

export class PostsGroup extends HttpApiGroup.make("posts").add(
	HttpApiEndpoint.get("list", "/posts", {
		success: Schema.Array(PostSummary),
	}),
	HttpApiEndpoint.get("bySlug", "/posts/:slug", {
		params: { slug: Schema.String },
		success: PublishedPost,
		error: PostNotFound,
	})
) {}

export class ProjectsGroup extends HttpApiGroup.make("projects").add(
	HttpApiEndpoint.get("list", "/projects", {
		success: Schema.Array(Project),
	})
) {}

export class WatchingGroup extends HttpApiGroup.make("watching").add(
	HttpApiEndpoint.get("diary", "/watching", {
		success: Diary,
	})
) {}

export class PublicApi extends HttpApi.make("public")
	.add(PostsGroup, ProjectsGroup, WatchingGroup)
	.prefix("/api") {}
