// Access as the tests see it: a local signing key in place of the team's
// published key set, and a fixed Access config in place of the Worker's env.
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Jwk from "effect/jose/Jwk";
import * as Jwks from "effect/jose/Jwks";
import * as Jwt from "effect/jose/Jwt";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import type { AccessConfig } from "@/server/access";
import { AccessKeys, AccessSettings } from "@/server/access";

import { ADMIN_EMAIL } from "./env";

export const TEAM_DOMAIN = "https://team.cloudflareaccess.com";
export const AUDIENCE = "test-audience";
export const AGENT_CLIENT_ID = "agent-client.access";
export const KEY_ID = "access-key-1";

const TOKEN_LIFETIME_SECONDS = 600;

const MILLIS_PER_SECOND = 1000;

// Access as prod configures it, without the dev bypass.
export const prodAccess: AccessConfig = {
	teamDomain: TEAM_DOMAIN,
	audience: AUDIENCE,
	adminEmail: ADMIN_EMAIL,
	agentClientId: AGENT_CLIENT_ID,
	devIdentity: Option.none(),
};

// Access as `alchemy dev` configures it: no team, every request signed in.
export const devAccess: AccessConfig = {
	teamDomain: "",
	audience: "",
	adminEmail: ADMIN_EMAIL,
	agentClientId: "",
	devIdentity: Option.some("dev@localhost"),
};

export function accessSettings(config: AccessConfig) {
	return Layer.succeed(AccessSettings, { load: Effect.succeed(config) });
}

// A key pair standing in for the team's signing key.
export const generateSigningKey = Effect.fn("generateSigningKey")(function* (
	kid: string
) {
	const pair = yield* Jwk.generateKeyPair({ algorithm: "RS256", kid });
	const privateKey = yield* Jwk.importPrivate(pair.privateKey, "RS256");

	return { kid, publicJwk: pair.publicKey, privateKey };
});

export type SigningKey = Effect.Success<ReturnType<typeof generateSigningKey>>;

// Serves the given public key as the team's key set, for TEAM_DOMAIN only.
export function accessKeys(key: SigningKey) {
	return Layer.effect(
		AccessKeys,
		Effect.gen(function* () {
			const keySet = yield* Jwks.makeLocal({ keys: [key.publicJwk] });

			return {
				forTeam: (teamDomain: string) =>
					teamDomain === TEAM_DOMAIN
						? Effect.succeed(keySet)
						: Effect.die(new Error(`Unexpected team ${teamDomain}`)),
			};
		})
	);
}

const TokenClaims = Schema.Struct({
	iss: Schema.String,
	aud: Schema.String,
	iat: Schema.Int,
	exp: Schema.Int,
	email: Schema.optionalKey(Schema.String),
	common_name: Schema.optionalKey(Schema.String),
});

// Who a token names: a browser login carries `email`, a service token
// `common_name` (its client ID).
export type TokenIdentity =
	| { readonly email: string }
	| { readonly common_name: string };

export interface TokenOptions {
	readonly identity: TokenIdentity;
	readonly audience?: string;
	readonly issuer?: string;
	readonly expiresInSeconds?: number;
}

// A token as Access signs it: a browser login carries `email`, a service
// token `common_name`.
export const signToken = Effect.fn("signToken")(function* (
	key: SigningKey,
	options: TokenOptions
) {
	const now = Math.floor((yield* Clock.currentTimeMillis) / MILLIS_PER_SECOND);

	const token = yield* Jwt.sign(
		TokenClaims,
		{
			iss: options.issuer ?? TEAM_DOMAIN,
			aud: options.audience ?? AUDIENCE,
			iat: now,
			exp: now + (options.expiresInSeconds ?? TOKEN_LIFETIME_SECONDS),
			...options.identity,
		},
		key.privateKey,
		{ kid: key.kid }
	);

	return Redacted.value(token);
});
