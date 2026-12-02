// The Worker's own check of Cloudflare Access. Access puts a signed JWT in
// `Cf-Access-Jwt-Assertion` on every request it lets through to /api/admin;
// verifying it here too means the admin API fails closed if Access is ever
// missing or misrouted.
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Signature from "effect/crypto/Signature";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import type * as JoseError from "effect/jose/JoseError";
import * as Jwks from "effect/jose/Jwks";
import * as Jwt from "effect/jose/Jwt";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";

import { AdminAccess } from "@/api/admin-api";
import type { AdminIdentity } from "@/domain/access";
import { AccessDenied, Agent, Author, CurrentAdmin } from "@/domain/access";
import { loadWorkerEnv } from "@/env";

// What the check needs from the Worker's env. Empty strings mean "not set":
// stages other than prod have no Access application, so their admin API
// fails closed unless the dev bypass is on.
export interface AccessConfig {
	readonly teamDomain: string;
	readonly audience: string;
	readonly adminEmail: string;
	readonly agentClientId: string;
	// The identity `alchemy dev` signs every request in as (`dev.access` in
	// alchemy.run.ts). A deployed Worker never has it.
	readonly devIdentity: Option.Option<string>;
}

// `alchemy dev` sets ALCHEMY_DEV_ACCESS from `dev.access` in alchemy.run.ts.
const DevAccessEnv = Schema.Struct({
	ALCHEMY_DEV_ACCESS: Schema.Struct({
		identity: Schema.Struct({ email: Schema.String }),
	}),
});

// The Access config, read per request: the Worker's env is only reachable
// inside a request (src/env.ts).
export class AccessSettings extends Context.Service<
	AccessSettings,
	{ readonly load: Effect.Effect<AccessConfig> }
>()("app/server/AccessSettings") {
	static readonly layer = Layer.succeed(AccessSettings, {
		load: Effect.promise(loadWorkerEnv).pipe(
			Effect.map((env): AccessConfig => ({
				teamDomain: env.ACCESS_TEAM_DOMAIN,
				audience: env.ACCESS_AUD,
				adminEmail: env.ADMIN_EMAIL,
				agentClientId: env.ACCESS_AGENT_CLIENT_ID,
				devIdentity: Schema.decodeUnknownOption(DevAccessEnv)(env).pipe(
					Option.map(
						({ ALCHEMY_DEV_ACCESS }) => ALCHEMY_DEV_ACCESS.identity.email
					)
				),
			}))
		),
	});
}

// The signing keys of an Access team, from its `/cdn-cgi/access/certs`.
export class AccessKeys extends Context.Service<
	AccessKeys,
	{
		readonly forTeam: (
			teamDomain: string
		) => Effect.Effect<Jwks.Jwks["Service"], JoseError.JoseError>;
	}
>()("app/server/AccessKeys", {
	make: Effect.gen(function* () {
		const client = yield* HttpClient.HttpClient;
		const scope = yield* Effect.scope;
		// One key set per team for the life of the isolate: it caches the
		// fetched keys and refetches when they rotate.
		const keySets = new Map<string, Jwks.Jwks["Service"]>();

		const forTeam = Effect.fn("AccessKeys.forTeam")(function* (
			teamDomain: string
		) {
			const cached = keySets.get(teamDomain);

			if (cached !== undefined) {
				return cached;
			}

			const keySet = yield* Jwks.makeRemote({
				url: new URL("/cdn-cgi/access/certs", teamDomain).href,
			}).pipe(
				Effect.provideService(HttpClient.HttpClient, client),
				Effect.provideService(Scope.Scope, scope)
			);

			keySets.set(teamDomain, keySet);

			return keySet;
		});

		return { forTeam };
	}),
}) {
	// A redirected key set is refused rather than followed (Jwks.makeRemote).
	static readonly layer = Layer.effect(this, this.make).pipe(
		Layer.provide(FetchHttpClient.layer),
		Layer.provide(
			Layer.succeed(FetchHttpClient.RequestInit, { redirect: "manual" })
		)
	);
}

// A browser login's token carries the email. A service token's carries
// `common_name`, the token's client ID, and no email.
const AccessClaims = Schema.Struct({
	email: Schema.optionalKey(Schema.Unknown),
	common_name: Schema.optionalKey(Schema.Unknown),
});

// Access signs its tokens with RS256.
const ALGORITHMS = ["RS256"] as const;

const verifyToken = Effect.fn("AdminAccess.verifyToken")(function* (
	token: string,
	config: AccessConfig
) {
	const keySet = yield* (yield* AccessKeys).forTeam(config.teamDomain);

	return yield* Jwt.verifyWithKeySet(AccessClaims, token, {
		issuer: config.teamDomain,
		audience: config.audience,
		algorithms: ALGORITHMS,
	}).pipe(Effect.provideService(Jwks.Jwks, keySet));
});

// Who the request comes from, or why it was turned away.
export const verifyAdmin = Effect.fn("verifyAdmin")(function* (
	headers: Readonly<Record<string, string | undefined>>
): Effect.fn.Return<
	AdminIdentity,
	AccessDenied,
	AccessSettings | AccessKeys | Signature.Signature
> {
	const config = yield* (yield* AccessSettings).load;

	if (Option.isSome(config.devIdentity)) {
		return Author.make({ email: config.devIdentity.value });
	}

	if (config.teamDomain === "" || config.audience === "") {
		return yield* new AccessDenied({ reason: "Access is not configured" });
	}

	const token = headers["cf-access-jwt-assertion"];

	if (token === undefined || token === "") {
		return yield* new AccessDenied({ reason: "Missing Access token" });
	}

	const { claims } = yield* verifyToken(token, config).pipe(
		Effect.tapError((error) =>
			Effect.logWarning("Access token rejected", error)
		),
		Effect.mapError(() => new AccessDenied({ reason: "Invalid Access token" }))
	);

	if (Predicate.isString(claims.email)) {
		if (claims.email !== config.adminEmail) {
			return yield* new AccessDenied({ reason: "Not the admin" });
		}

		return Author.make({ email: claims.email });
	}

	if (!Predicate.isString(claims.common_name)) {
		return yield* new AccessDenied({ reason: "Token names no one" });
	}

	// Empty outside prod, where no agent token exists, so this fails closed.
	if (
		config.agentClientId === "" ||
		claims.common_name !== config.agentClientId
	) {
		return yield* new AccessDenied({ reason: "Not the agent token" });
	}

	return Agent.make({ clientId: config.agentClientId });
});

// The AdminAccess middleware: verifies the request, then runs the handler with
// the verified admin as CurrentAdmin.
export const AdminAccessLive = Layer.effect(
	AdminAccess,
	Effect.gen(function* () {
		const services = yield* Effect.context<
			AccessSettings | AccessKeys | Signature.Signature
		>();

		return AdminAccess.of((httpEffect) =>
			Effect.gen(function* () {
				const request = yield* HttpServerRequest.HttpServerRequest;

				const admin = yield* verifyAdmin(request.headers).pipe(
					Effect.provideContext(services)
				);

				return yield* Effect.provideService(httpEffect, CurrentAdmin, admin);
			})
		);
	})
);

// Verifies signatures with the runtime's Web Crypto.
export const WebCryptoSignature = Signature.layerWebCrypto.pipe(
	Layer.provide(SecureRandom.layerWebCrypto)
);

// The middleware with its production dependencies. Built once per isolate, so
// the Access key set is fetched once and shared by every request.
export const AdminAccessLayer = AdminAccessLive.pipe(
	Layer.provide(AccessSettings.layer),
	Layer.provide(AccessKeys.layer),
	Layer.provide(WebCryptoSignature)
);
