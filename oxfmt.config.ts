import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

const generatedFiles = ["src/db/migrations/**"];
const vendoredFiles = ["tools/oxlint/anti-slop/**"];

export default defineConfig({
	...ultracite,
	ignorePatterns: [
		...(ultracite.ignorePatterns ?? []),
		...generatedFiles,
		...vendoredFiles,
	],
	useTabs: true,
	sortTailwindcss: {
		functions: ["clsx", "tw", "twMerge", "twJoin", "tv"],
		stylesheet: "./src/styles.css",
	},
});
