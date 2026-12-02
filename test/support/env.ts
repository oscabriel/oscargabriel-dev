import * as Layer from "effect/Layer";

import { WorkerEnv } from "@/env";

import type { WebsiteEnv } from "../../alchemy.run.ts";
import { SqliteD1 } from "./d1";
import { emptyKv, MemoryR2 } from "./r2";

export const ADMIN_EMAIL = "admin@example.com";

// A Worker env over local fakes. Each call is a fresh database and bucket.
export function createTestEnv() {
	const db = new SqliteD1();
	const media = new MemoryR2();

	const fake = {
		DB: db,
		MEDIA: media,
		REPO_CACHE: emptyKv,
		GITHUB_TOKEN: "test-token",
		ADMIN_EMAIL,
		ACCESS_TEAM_DOMAIN: "",
		ACCESS_AUD: "",
		ACCESS_AGENT_CLIENT_ID: "",
	};

	// SAFETY: the fakes implement the parts of D1, R2 and KV that the services
	// under test call; the bindings' full interfaces are far larger.
	// oxlint-disable-next-line anti-slop/no-chained-type-assertions, typescript/no-unsafe-type-assertion
	const env = fake as unknown as WebsiteEnv;

	return { env, db, media, layer: Layer.succeed(WorkerEnv, env) };
}

export type TestEnv = ReturnType<typeof createTestEnv>;
