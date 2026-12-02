import * as Schema from "effect/Schema";

// The site's public data couldn't be read: the API didn't answer, or answered
// with something that didn't decode. A page shows its own "couldn't load"
// state; a missing post is `PostNotFound`, not this.
export class ContentUnavailable extends Schema.TaggedError<ContentUnavailable>()(
	"ContentUnavailable",
	{}
) {}
