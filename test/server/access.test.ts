import { describe, expect, test } from "bun:test";

import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { AccessDenied } from "@/domain/access";
import type { AccessConfig } from "@/server/access";

import {
	AGENT_CLIENT_ID,
	devAccess,
	generateSigningKey,
	prodAccess,
	signToken,
} from "../support/access";
import type { TokenOptions } from "../support/access";
import { ADMIN_EMAIL } from "../support/env";
import { withHarness } from "../support/server";

interface Attempt {
	readonly access: AccessConfig;
	// The token to send, signed with the team's key unless `foreignKey`.
	readonly token?: TokenOptions;
	readonly foreignKey?: boolean;
	readonly header?: string;
}

const decodeDenied = Schema.decodeOption(Schema.fromJsonString(AccessDenied));

// Lists the admin's posts as the given request, and says how it went: the
// status, and the reason when the answer is AccessDenied.
async function attempt({ access, token, foreignKey = false, header }: Attempt) {
	return await withHarness(
		({ fetch, signingKey }) =>
			Effect.gen(function* () {
				const key = foreignKey
					? yield* generateSigningKey("access-key-1")
					: signingKey;

				const assertion =
					header ??
					(token === undefined ? undefined : yield* signToken(key, token));

				const response = yield* Effect.promise(
					async () =>
						await fetch("/api/admin/posts", {
							headers:
								assertion === undefined
									? {}
									: { "cf-access-jwt-assertion": assertion },
						})
				);

				const body = yield* Effect.promise(async () => await response.text());

				const denied = decodeDenied(body);

				return {
					status: response.status,
					reason: Option.getOrUndefined(denied)?.reason,
				};
			}),
		{ access }
	);
}

describe("AdminAccess", () => {
	test("lets the admin's browser login through", async () => {
		const result = await attempt({
			access: prodAccess,
			token: { identity: { email: ADMIN_EMAIL } },
		});

		expect(result).toEqual({ status: 200, reason: undefined });
	});

	test("lets the agent's service token through", async () => {
		const result = await attempt({
			access: prodAccess,
			token: { identity: { common_name: AGENT_CLIENT_ID } },
		});

		expect(result.status).toBe(200);
	});

	test("turns away anyone else's login", async () => {
		const result = await attempt({
			access: prodAccess,
			token: { identity: { email: "someone@example.com" } },
		});

		expect(result).toEqual({
			status: 401,
			reason: "Not the admin",
		});
	});

	test("turns away another service token", async () => {
		const result = await attempt({
			access: prodAccess,
			token: { identity: { common_name: "someone-else.access" } },
		});

		expect(result.status).toBe(401);
	});

	test("turns away a service token when no agent token is configured", async () => {
		const result = await attempt({
			access: { ...prodAccess, agentClientId: "" },
			token: { identity: { common_name: "" } },
		});

		expect(result.status).toBe(401);
	});

	test("turns away a token signed with another key", async () => {
		const result = await attempt({
			access: prodAccess,
			token: { identity: { email: ADMIN_EMAIL } },
			foreignKey: true,
		});

		expect(result).toEqual({
			status: 401,
			reason: "Invalid Access token",
		});
	});

	test("turns away a token for another application or issuer", async () => {
		const audience = await attempt({
			access: prodAccess,
			token: { identity: { email: ADMIN_EMAIL }, audience: "other-app" },
		});

		const issuer = await attempt({
			access: prodAccess,
			token: {
				identity: { email: ADMIN_EMAIL },
				issuer: "https://evil.cloudflareaccess.com",
			},
		});

		expect(audience.status).toBe(401);
		expect(issuer.status).toBe(401);
	});

	test("turns away an expired token", async () => {
		const result = await attempt({
			access: prodAccess,
			token: { identity: { email: ADMIN_EMAIL }, expiresInSeconds: -60 },
		});

		expect(result.status).toBe(401);
	});

	test("turns away a request without a token, or with garbage", async () => {
		const missing = await attempt({ access: prodAccess });
		const garbage = await attempt({ access: prodAccess, header: "not-a-jwt" });

		expect(missing).toEqual({
			status: 401,
			reason: "Missing Access token",
		});
		expect(garbage.status).toBe(401);
	});

	test("fails closed when Access isn't configured", async () => {
		const result = await attempt({
			access: { ...prodAccess, teamDomain: "", audience: "" },
			token: { identity: { email: ADMIN_EMAIL } },
		});

		expect(result).toEqual({
			status: 401,
			reason: "Access is not configured",
		});
	});

	test("signs every request in under alchemy dev", async () => {
		const result = await attempt({ access: devAccess });

		expect(result.status).toBe(200);
	});

	test("leaves the public API open", async () => {
		const status = await withHarness(
			({ fetch }) =>
				Effect.promise(async () => {
					const response = await fetch("/api/posts");

					return response.status;
				}),
			{ access: prodAccess }
		);

		expect(status).toBe(200);
	});
});
