import { describe, expect, test } from "bun:test";

import { SLUG, slugify } from "@/posts/slug";

describe("slugify", () => {
	test("drops apostrophes and turns runs of symbols into one hyphen", () => {
		expect(slugify("TanStack's Open. AI. SDK.")).toBe("tanstacks-open-ai-sdk");
	});

	test("strips accents and edge hyphens", () => {
		expect(slugify("  Café — Crème! ")).toBe("cafe-creme");
	});

	test("makes slugs the post URL pattern accepts", () => {
		expect(SLUG.test(slugify("A Tour of Alchemy via Better-T-Stack"))).toBe(
			true
		);
	});
});
