import type { PostDraft } from "@/domain/post";

export function draft(overrides: Partial<PostDraft> = {}): PostDraft {
	return {
		slug: "hello-world",
		title: "Hello world",
		summary: "A first post",
		body: "# Hello\n\nSome text.\n",
		headerImageId: null,
		headerImageCaption: null,
		...overrides,
	};
}
