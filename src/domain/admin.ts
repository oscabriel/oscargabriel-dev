import * as Schema from "effect/Schema";

// The admin API couldn't be used: it didn't answer, answered with something
// that didn't decode, or failed in a way the admin has no answer for. The
// message is for the author, in the failure banner ("The post didn't save:
// <message>").
export class AdminUnavailable extends Schema.TaggedError<AdminUnavailable>()(
	"AdminUnavailable",
	{ message: Schema.String }
) {}
