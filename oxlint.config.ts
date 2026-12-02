import { recommended as effectRecommended } from "@effect/tsgo/oxlint-presets";
import { defineConfig } from "oxlint";
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";

const generatedFiles = ["src/db/migrations/**"];
const vendoredFiles = [".claude/**", "tools/oxlint/anti-slop/**"];

export default defineConfig({
	extends: [core, antiSlop, effectRecommended],
	ignorePatterns: [
		...(core.ignorePatterns ?? []),
		...generatedFiles,
		...vendoredFiles,
	],
	jsPlugins: [
		{
			name: "anti-slop-effect",
			specifier: "./tools/oxlint/anti-slop/effect/index.ts",
		},
	],
	options: {
		denyWarnings: true,
		reportUnusedDisableDirectives: "error",
		typeAware: true,
	},
	rules: {
		"anti-slop-effect/no-manual-effect-error-tag": "error",
		"anti-slop-effect/no-manual-tag-comparison": "error",
		"anti-slop-effect/no-manual-tagged-construction": "error",
		"anti-slop-effect/no-service-constructor-imports": "error",
		"anti-slop-effect/prefer-effect-match": "error",

		// Strict Effect rules, as supervillain runs them: inside an Effect, reach
		// for Effect's services instead of the globals.
		"effecttsgo/crypto-random-uuid-in-effect": "error",
		"effecttsgo/global-console-in-effect": "error",
		"effecttsgo/global-date-in-effect": "error",
		"effecttsgo/global-fetch-in-effect": "error",
		"effecttsgo/global-json-in-effect": "error",
		"effecttsgo/process-env-in-effect": "error",
		"effecttsgo/effect-try-without-catch": "error",
		"effecttsgo/extends-native-error": "error",
		"effecttsgo/missing-concurrency-option": "error",
		"effecttsgo/provide-merge-all-to-array": "error",
		"effecttsgo/strict-effect-provide": "error",

		// Off as in supervillain: brands on every Schema class are noise here.
		"effecttsgo/schema-class-missing-brand": "off",

		// TypeScript already rejects a redeclared value, and Effect pairs each
		// Schema with a type of the same name (`PostDraft` and `PostDraft`).
		"no-redeclare": "off",

		// Effect defines services, errors and schemas as classes.
		"max-classes-per-file": "off",
		// False positive on Effect error constructors like `Schema.TaggedError<Self>()(...)`.
		"unicorn/throw-new-error": "off",
		"func-names": "off",
		// Effect UI's guide writes view helpers as `const View = <M>(h) => …`;
		// here they are `function View<M>(h) {…}` declarations, which this rule
		// enforces. Arrow functions stay fine inline (callbacks, `update` arms).
		"func-style": ["error", "declaration"],
		// Mutually recursive helpers, such as the post renderer's walkers over
		// inline markdown, call function declarations further down the file.
		"no-use-before-define": ["error", { functions: false }],
	},
});
