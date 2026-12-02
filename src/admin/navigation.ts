import { Router } from "effect/ui";

import { AppRoute } from "@/routes";

// The routes with `push` and `replace`, for the admin's Commands. Kept out of
// routes.ts so pages that only print links don't bundle the Router's
// Commands.
export const AdminNavigation = Router.navigable(AppRoute);
