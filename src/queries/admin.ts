import * as Schema from "effect/Schema";
import { Query } from "effect/ui";

import { AccessDenied } from "@/domain/access";
import { AdminUnavailable } from "@/domain/admin";
import { MediaFile } from "@/domain/media";
import { AdminPost, AdminPostSummary, PostIdNotFound } from "@/domain/post";
import { AdminContent } from "@/queries/admin-content";

const AdminFailure = Schema.Union([AccessDenied, AdminUnavailable]);

// The admin reads what an agent or the terminal may have changed a moment
// ago, so nothing it shows is fresh for long: a page that mounts again asks
// again, and shows what it had meanwhile.
const ADMIN_STALE_TIME = "5 seconds";

// Every post, drafts included, newest first: the admin's sidebar.
export class ListAdminPosts extends Query.Service<ListAdminPosts>()(
	"admin/ListAdminPosts",
	{
		success: Schema.Array(AdminPostSummary),
		error: AdminFailure,
		staleTime: ADMIN_STALE_TIME,
	}
) {
	static readonly layer = this.toLayer(
		AdminContent.useSync((content) => () => content.listPosts)
	);
}

// One post with every editable field, for the editor.
export class GetAdminPost extends Query.Service<GetAdminPost>()(
	"admin/GetAdminPost",
	{
		args: { id: Schema.Int },
		success: AdminPost,
		error: Schema.Union([PostIdNotFound, AccessDenied, AdminUnavailable]),
		staleTime: ADMIN_STALE_TIME,
	}
) {
	static readonly layer = this.toLayer(
		AdminContent.useSync((content) => content.postById)
	);
}

// The media library, newest first, for choosing a header image.
export class ListMedia extends Query.Service<ListMedia>()("admin/ListMedia", {
	success: Schema.Array(MediaFile),
	error: AdminFailure,
	staleTime: ADMIN_STALE_TIME,
}) {
	static readonly layer = this.toLayer(
		AdminContent.useSync((content) => () => content.listMedia)
	);
}
