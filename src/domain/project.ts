import * as Schema from "effect/Schema";

// What GitHub says about a project's repo.
export const RepoStats = Schema.Struct({
	stars: Schema.Int,
	pushedAt: Schema.String,
});

export type RepoStats = typeof RepoStats.Type;

// A project on the projects page. `stats` and `updatedAt` are null when
// GitHub has never been read for the repo.
export const Project = Schema.Struct({
	title: Schema.String,
	description: Schema.String,
	liveUrl: Schema.String,
	repoOwner: Schema.String,
	repoName: Schema.String,
	stats: Schema.NullOr(RepoStats),
	updatedAt: Schema.NullOr(Schema.Date),
});

export type Project = typeof Project.Type;
