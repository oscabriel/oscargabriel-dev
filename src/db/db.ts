import * as D1Client from "@effect/sql-d1/D1Client";
import * as SQLiteD1Drizzle from "drizzle-orm/effect-d1";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { relations } from "@/db/relations";
import { WorkerEnv } from "@/env";

const D1FromWorkerEnv = Layer.unwrap(
	Effect.gen(function* () {
		const env = yield* WorkerEnv;

		// SAFETY: `env.DB` is the D1 binding the Workers runtime hands us; `D1Database` is abstract, so no constructor could ever make one.
		// oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment
		return D1Client.layer({ db: env.DB });
	})
);

export class Db extends Context.Service<Db>()("app/Db", {
	make: SQLiteD1Drizzle.makeWithDefaults({ relations }),
}) {
	static readonly layer = Layer.effect(this, this.make).pipe(
		Layer.provide(D1FromWorkerEnv)
	);
}
