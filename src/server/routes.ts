import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
// Every server-side route that isn't a page, as one HttpRouter Layer for the
// Effect UI server entry (entry.server.ts) to merge into its app layer:
//
//   /api/*           PublicApi (src/api/public-api.ts)
//   /api/admin/*     AdminApi (src/api/admin-api.ts), behind AdminAccess
//   GET /media/*     media library objects from R2
//   /ingest/*        the PostHog relay
//
// Nothing here touches `cloudflare:workers` while the Layer builds, so the
// build can import and build it in Node to prerender pages; bindings are
// loaded per request.
import * as HttpServer from "effect/http/HttpServer";
import * as Layer from "effect/Layer";

import { WorkerEnv } from "@/env";
import { AdminAccessLayer } from "@/server/access";
import { AdminHandlers } from "@/server/admin-handlers";
import { ServerAdminApi, ServerPublicApi } from "@/server/api";
import { AdminBodyLimit } from "@/server/body-limit";
import { IngestRoute } from "@/server/ingest-route";
import { MediaRoute, mediaRouteEnv } from "@/server/media-route";
import { PublicHandlers } from "@/server/public-handlers";
import { AdminServices, PublicServices } from "@/server/request-services";

// Both APIs' routes. They still need their middleware: PublicServices,
// AdminAccess, AdminBodyLimit and AdminServices. Tests provide their own.
export const ApiRoutes = Layer.mergeAll(
	HttpApiBuilder.layer(ServerPublicApi).pipe(Layer.provide(PublicHandlers)),
	HttpApiBuilder.layer(ServerAdminApi).pipe(Layer.provide(AdminHandlers))
).pipe(Layer.provide(HttpServer.layerServices));

// The production middleware for ApiRoutes.
export const ApiMiddleware = Layer.mergeAll(
	PublicServices.layer,
	AdminServices.layer,
	AdminAccessLayer,
	AdminBodyLimit.layer
);

// Layer<never, never, HttpRouter.HttpRouter>: merge it into the app layer
// that HtmlServerVite (or HttpRouter.toWebHandler) serves.
export const ServerRoutes = Layer.mergeAll(
	ApiRoutes.pipe(Layer.provide(ApiMiddleware)),
	MediaRoute.pipe(Layer.provide(mediaRouteEnv(WorkerEnv.layer))),
	IngestRoute
);
