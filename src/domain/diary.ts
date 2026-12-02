import * as Schema from "effect/Schema";

// One diary entry from a Letterboxd member's RSS feed.
export const DiaryEntry = Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	year: Schema.NullOr(Schema.Int),
	// Half stars out of five, so 3.5 is ★★★½; null when the watch went unrated.
	rating: Schema.NullOr(Schema.Finite),
	rewatch: Schema.Boolean,
	// The calendar day the member logged, "YYYY-MM-DD", with no time or zone.
	watchedOn: Schema.String,
	url: Schema.String,
	poster: Schema.NullOr(Schema.String),
});

export type DiaryEntry = typeof DiaryEntry.Type;

// The watching page's data. `available` is false when Letterboxd couldn't be
// read and no copy was kept; `latestIsRecent` says whether the newest watch
// was today or yesterday in the author's zone.
export const Diary = Schema.Struct({
	profile: Schema.String,
	available: Schema.Boolean,
	entries: Schema.Array(DiaryEntry),
	latestIsRecent: Schema.Boolean,
});

export type Diary = typeof Diary.Type;
