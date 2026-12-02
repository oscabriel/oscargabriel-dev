import * as Match from "effect/Match";

import type { AccessDenied } from "@/domain/access";
import type { AdminUnavailable } from "@/domain/admin";
import type { PostIdNotFound, UnsupportedMarkdown } from "@/domain/post";

// A failure the admin reports in a sentence of its own, such as "The post
// didn't save: <this>". The failures a screen answers differently (a stale
// save, a taken slug) are matched there first.
export type DescribedFailure =
	| AccessDenied
	| AdminUnavailable
	| PostIdNotFound
	| UnsupportedMarkdown;

export const describeFailure: (failure: DescribedFailure) => string =
	Match.type<DescribedFailure>().pipe(
		Match.tagsExhaustive({
			AccessDenied: () =>
				"your Cloudflare Access session has ended; sign in again and reload",
			AdminUnavailable: ({ message }) => message,
			PostIdNotFound: () => "the post doesn’t exist any more",
			UnsupportedMarkdown: ({ line, message }) =>
				`line ${line} of the body isn’t Markdown the blog renders (${message})`,
		})
	);

// The same, as a sentence of its own: "Your Cloudflare Access session has
// ended; …."
export function describeFailureSentence(failure: DescribedFailure): string {
	const text = describeFailure(failure);

	return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}
