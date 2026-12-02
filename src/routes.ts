import * as Schema from "effect/Schema";
import { Route } from "effect/ui";

// Every URL the site answers with a page, with the same paths the TanStack
// site had. API, media and PostHog paths are not pages: the server entry
// routes them before the page handler (src/server/routes.ts).
//
// A literal segment beats a param whatever the order, so `/admin/posts/new`
// wins over `/admin/posts/:id`, and an id that isn't an integer falls through
// to NotFound, as the old route's `Number.isInteger` check did.
export const AppRoute = Route.union({
	Home: Route.make("/"),
	Blog: Route.make("/blog"),
	Post: Route.make("/blog/:slug", { params: { slug: Schema.String } }),
	Projects: Route.make("/projects"),
	Cv: Route.make("/cv"),
	Gallery: Route.make("/gallery"),
	Watching: Route.make("/watching"),
	Admin: Route.make("/admin"),
	AdminNewPost: Route.make("/admin/posts/new"),
	AdminPost: Route.make("/admin/posts/:id", { params: { id: Schema.Int } }),
	NotFound: Route.make("/*"),
});

export type AppRoute = typeof AppRoute.Type;

// The admin's routes. The admin is a tool, not a page of the book: it has
// its own layout and no leaf.
export const AdminRoute = AppRoute.subset([
	"Admin",
	"AdminNewPost",
	"AdminPost",
]);

export type AdminRoute = typeof AdminRoute.Type;

export const isAdminRoute: (route: AppRoute) => route is AdminRoute =
	Schema.is(AdminRoute);

// The pages the build writes to static HTML. They read no runtime data, so
// the Worker never renders them: their files are served as assets.
// `/404` is what the asset server answers for a path with no file when the
// Worker doesn't (see alchemy.run.ts).
export const PRERENDERED_PATHS: readonly string[] = [
	AppRoute.Home.href(),
	AppRoute.Cv.href(),
	AppRoute.Gallery.href(),
	AppRoute.NotFound.href({ params: { "*": "404" } }),
];
