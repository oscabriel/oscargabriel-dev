import * as Context from "effect/Context";
import * as Schema from "effect/Schema";

// Who an admin request came from. The author signs in through a browser;
// agents send the Access service token that alchemy.run.ts makes for them.
export const Author = Schema.TaggedStruct("Author", { email: Schema.String });

export const Agent = Schema.TaggedStruct("Agent", { clientId: Schema.String });

export const AdminIdentity = Schema.Union([Author, Agent]);

export type AdminIdentity = typeof AdminIdentity.Type;

// The admin a request was verified as, for the handlers behind the Access
// check.
export class CurrentAdmin extends Context.Service<
	CurrentAdmin,
	AdminIdentity
>()("app/CurrentAdmin") {}

// The request didn't prove it comes from the admin. Cloudflare Access turns
// such requests away at the edge in production; the Worker checks again so the
// admin API fails closed if Access is missing or misrouted.
export class AccessDenied extends Schema.TaggedError<AccessDenied>()(
	"AccessDenied",
	{ reason: Schema.String },
	{ httpApiStatus: 401 }
) {}
