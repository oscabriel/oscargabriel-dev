import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import type { WebsiteEnv } from "../alchemy.run.ts";

// Types `env` from `cloudflare:workers` as the bindings Alchemy hands the
// Worker. `Cloudflare.Env` is a global namespace interface in workers-types,
// so merging into it is the only way to type the module without a cast.
/* oxlint-disable typescript/no-namespace, typescript/no-empty-interface, typescript/no-empty-object-type */
declare global {
	namespace Cloudflare {
		interface Env extends WebsiteEnv {}
	}
}
/* oxlint-enable typescript/no-namespace, typescript/no-empty-interface, typescript/no-empty-object-type */

// `cloudflare:workers` exists only inside workerd. The build imports the server
// entry in Node to prerender pages, so nothing may import it at module load:
// each request asks for it here instead. The module system caches it, so every
// call after the first is cheap.
export async function loadWorkerEnv(): Promise<WebsiteEnv> {
	const { env } = await import("cloudflare:workers");

	return env;
}

// The Worker's bindings, for Effect code. Provide `WorkerEnv.layer` in the
// per-request scope that builds the services reading it.
export class WorkerEnv extends Context.Service<WorkerEnv, WebsiteEnv>()(
	"app/WorkerEnv",
	{
		make: Effect.promise(loadWorkerEnv),
	}
) {
	static readonly layer = Layer.effect(this, this.make);
}
