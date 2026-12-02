import * as Schema from "effect/Schema";
import { Query } from "effect/ui";

import { ContentUnavailable } from "@/domain/content";
import { Project } from "@/domain/project";
import { PublicContent } from "@/queries/public-content";

// The projects page: each project with its GitHub stats, newest push first.
export class ListProjects extends Query.Service<ListProjects>()(
	"projects/ListProjects",
	{
		success: Schema.Array(Project),
		error: ContentUnavailable,
		staleTime: "1 minute",
	}
) {
	static readonly layer = this.toLayer(
		PublicContent.useSync((content) => () => content.listProjects)
	);
}
