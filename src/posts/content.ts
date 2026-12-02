import { tokenize as bash } from "@twinkleplop/bash";
import type { LanguageFactory, TokenizeResult } from "@twinkleplop/core";
import { tokenize as diff } from "@twinkleplop/diff";
import { tokenize as javascript } from "@twinkleplop/javascript";
import { tokenize as json } from "@twinkleplop/json";
import { tokenize as python } from "@twinkleplop/python";
import { tokenize as sql } from "@twinkleplop/sql";
import { tokenize as tsx } from "@twinkleplop/tsx";
import { tokenize as typescript } from "@twinkleplop/typescript";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
// Renders a post body when it is saved: parses the Markdown into the document
// Effect UI's `Markdown.view` draws, highlights each code block with
// Twinkleplop, and lists the headings with their anchors. Pure, so the admin's
// preview can run it in the browser too.
import type { Markdown } from "effect/ui/html";
import { MarkdownParser } from "effect/ui/html";
import GithubSlugger from "github-slugger";

import type {
	CodeSpan,
	HighlightedCode,
	PostContent,
	TocEntry,
} from "@/domain/post";
import { UnsupportedMarkdown } from "@/domain/post";

type Tokenizer = (source: string) => TokenizeResult;

// The fence names the old renderer accepted, each mapped to the Twinkleplop
// language that tokenizes it. Anything else renders as plain text.
const LANGUAGES = new Map<string, readonly [string, LanguageFactory]>([
	["bash", ["bash", bash]],
	["sh", ["bash", bash]],
	["shell", ["bash", bash]],
	["diff", ["diff", diff]],
	["javascript", ["javascript", javascript]],
	["js", ["javascript", javascript]],
	["json", ["json", json]],
	["python", ["python", python]],
	["sql", ["sql", sql]],
	["tsx", ["tsx", tsx]],
	["jsx", ["tsx", tsx]],
	["typescript", ["typescript", typescript]],
	["ts", ["typescript", typescript]],
]);

// Each language's tokenizer is built on first use and kept: building one
// compiles its reclassifier pipeline.
const tokenizers = new Map<string, Tokenizer>();

function tokenizerFor(fence: string): readonly [string, Tokenizer] | undefined {
	const entry = LANGUAGES.get(fence.toLowerCase());

	if (entry === undefined) {
		return undefined;
	}

	const [language, factory] = entry;
	const cached = tokenizers.get(language);

	if (cached !== undefined) {
		return [language, cached];
	}

	const made = factory();
	tokenizers.set(language, made);

	return [language, made];
}

const PLAIN = "";
const NEWLINE = "\n";

// `tokens` holds three numbers per token: type index, start, end.
const TOKEN_STRIDE = 3;

// Splits `text` at newlines into the current line and new ones, merging a span
// into the one before it when both have the same type.
function appendText(lines: CodeSpan[][], text: string, type: string) {
	const parts = text.split(NEWLINE);

	for (const [index, part] of parts.entries()) {
		if (index > 0) {
			lines.push([]);
		}

		const line = lines.at(-1);

		if (part === "" || line === undefined) {
			continue;
		}

		const last = line.at(-1);

		if (last !== undefined && last[1] === type) {
			line[line.length - 1] = [last[0] + part, type];
		} else {
			line.push([part, type]);
		}
	}
}

// Turns Twinkleplop's token triples into lines of spans. Text between tokens,
// such as spaces, is plain; a token that spans lines (a block comment) is cut
// at each newline, as Twinkleplop's own HTML renderer does.
export function toLines(source: string, result: TokenizeResult): CodeSpan[][] {
	const lines: CodeSpan[][] = [[]];
	const { tokens, token_types: types } = result;
	let at = 0;

	for (let index = 0; index < tokens.length; index += TOKEN_STRIDE) {
		const type = types[tokens[index] ?? 0] ?? PLAIN;
		const start = tokens[index + 1] ?? at;
		const end = tokens[index + 2] ?? start;

		if (start > at) {
			appendText(lines, source.slice(at, start), PLAIN);
		}

		appendText(lines, source.slice(start, end), type);
		at = end;
	}

	if (at < source.length) {
		appendText(lines, source.slice(at), PLAIN);
	}

	return lines;
}

export function highlight(block: Markdown.CodeBlock): HighlightedCode {
	const fence = Option.getOrElse(block.language, () => "");
	const tokenizer = tokenizerFor(fence);

	if (tokenizer === undefined) {
		const lines: CodeSpan[][] = [[]];

		appendText(lines, block.value, PLAIN);

		return { language: null, lines };
	}

	const [language, tokenize] = tokenizer;

	return { language, lines: toLines(block.value, tokenize(block.value)) };
}

// The plain text of one inline node, as the old renderer read it for a
// heading's slug: code spans and link text count, markup doesn't.
const nodeText: (node: Markdown.Inline) => string =
	Match.type<Markdown.Inline>().pipe(
		Match.tags({
			Text: (node) => node.value,
			InlineCode: (node) => node.value,
			Emphasis: (node) => inlineText(node.content),
			Strong: (node) => inlineText(node.content),
			Strikethrough: (node) => inlineText(node.content),
			Link: (node) => inlineText(node.content),
			Image: (node) => node.alt,
			HardBreak: () => " ",
		}),
		Match.orElse(() => "")
	);

export function inlineText(content: readonly Markdown.Inline[]): string {
	return content.map(nodeText).join("");
}

// The blocks nested directly inside a block, in reading order.
const childBlocks: (block: Markdown.Block) => readonly Markdown.Block[] =
	Match.type<Markdown.Block>().pipe(
		Match.tags({
			List: (list) => list.items.flatMap((item) => item.blocks),
			Blockquote: (quote) => quote.blocks,
			Island: (island) => island.blocks,
		}),
		Match.orElse(() => [])
	);

// Every block of the document, depth first, in reading order.
function* walk(blocks: readonly Markdown.Block[]): Generator<Markdown.Block> {
	for (const block of blocks) {
		yield block;
		yield* walk(childBlocks(block));
	}
}

const codeBlocks = Match.type<Markdown.Block>().pipe(
	Match.tag("CodeBlock", (block): readonly Markdown.CodeBlock[] => [block]),
	Match.orElse(() => [])
);

const headings = Match.type<Markdown.Block>().pipe(
	Match.tag("Heading", (block): readonly Markdown.Heading[] => [block]),
	Match.orElse(() => [])
);

// Renders a parsed document. One slugger per document, so a repeated heading
// gets `-1`, `-2` and so on, exactly as github-slugger numbered it before.
export function renderDocument(doc: Markdown.Document): PostContent {
	const slugger = new GithubSlugger();
	const blocks = [...walk(doc.blocks)];

	const toc = blocks.flatMap(headings).map((heading): TocEntry => {
		const text = inlineText(heading.content);

		return { id: slugger.slug(text), text, level: heading.level };
	});

	return { doc, code: blocks.flatMap(codeBlocks).map(highlight), toc };
}

// Parses and renders a post body, or says which line the parser rejected.
export function renderPostContent(
	body: string
): Result.Result<PostContent, UnsupportedMarkdown> {
	let doc: Markdown.Document;

	try {
		doc = MarkdownParser.parseMarkdown(body);
	} catch (error) {
		if (error instanceof MarkdownParser.ParseError) {
			return Result.fail(
				new UnsupportedMarkdown({ message: error.message, line: error.line })
			);
		}

		throw error;
	}

	return Result.succeed(renderDocument(doc));
}
