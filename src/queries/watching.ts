import { Query } from "effect/ui";

import { ContentUnavailable } from "@/domain/content";
import { Diary } from "@/domain/diary";
import { PublicContent } from "@/queries/public-content";

// The watching page: the Letterboxd diary, newest watch first.
export class GetDiary extends Query.Service<GetDiary>()("watching/GetDiary", {
	success: Diary,
	error: ContentUnavailable,
	staleTime: "1 minute",
}) {
	static readonly layer = this.toLayer(
		PublicContent.useSync((content) => () => content.diary)
	);
}
