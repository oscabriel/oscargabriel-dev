// The APIs as the server runs them: the shared definitions plus the
// server-only middleware that builds each request's services. Clients use
// PublicApi and AdminApi from src/api, which leave these out.
import * as HttpApi from "effect/http-api/HttpApi";

import { AdminAccess, AdminMediaGroup, AdminPostsGroup } from "@/api/admin-api";
import { PublicApi } from "@/api/public-api";
import { AdminBodyLimit } from "@/server/body-limit";
import { AdminServices, PublicServices } from "@/server/request-services";

export class ServerPublicApi extends PublicApi.middleware(PublicServices) {}

// The middleware added last runs first, so a request is checked by
// AdminAccess, then held to the body cap, and only then builds the admin's
// services: a rejected request never touches D1 or R2.
export class ServerAdminApi extends HttpApi.make("admin")
	.add(AdminPostsGroup, AdminMediaGroup)
	.middleware(AdminServices)
	.middleware(AdminBodyLimit)
	.middleware(AdminAccess)
	.prefix("/api/admin") {}
