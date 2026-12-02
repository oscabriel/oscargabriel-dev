import * as Match from "effect/Match";
import * as Option from "effect/Option";
import { Markdown } from "effect/ui/html";
import type { Html } from "effect/ui/html";

import type { CodeSpan, HighlightedCode, PostContent } from "@/domain/post";
import { leavesSite } from "@/lib/site";

// The body of a post, drawn from the document parsed when it was saved. The
// markup is what the TanStack site stored as HTML, so the `.post-body` rules
// in styles.css apply unchanged: headings carry their anchor ids and a
// hover-revealed self-link, links out of the book open in a new tab, and
// code blocks are Twinkleplop's `pre.twinkleplop` with one `span.l` per
// line and a `span.tok <type>` per token.

const NEWLINE = "\n";

// A fence the renderer had no language for was drawn as plain text and
// labelled "plaintext", as the old renderer did.
const PLAIN_LANGUAGE = "plaintext";

function Token<M>(h: Html.H<M>, [text, type]: CodeSpan) {
	return type === "" ? text : h.span.class("tok", type).children(text);
}

// One `span.l` per line, joined by newlines inside the `<code>`, so copying
// the block gives back the source.
function CodeLines<M>(h: Html.H<M>, lines: HighlightedCode["lines"]) {
	return lines.flatMap((line, index) => {
		const drawn = h.span
			.class("l")
			.children(line.map((span) => Token(h, span)));

		return index === 0 ? [drawn] : [NEWLINE, drawn];
	});
}

// The stored spans of a block, or the block as one plain run when they
// don't belong to it: a document saved before its code was highlighted, or
// spans that have drifted from the source. Text never goes missing.
function linesFor(
	block: Markdown.CodeBlock,
	stored: HighlightedCode | undefined
): HighlightedCode["lines"] {
	const matches =
		stored !== undefined &&
		stored.lines
			.map((line) => line.map(([text]) => text).join(""))
			.join(NEWLINE) === block.value;

	if (matches) {
		return stored.lines;
	}

	return block.value
		.split(NEWLINE)
		.map((line): CodeSpan[] => (line === "" ? [] : [[line, ""]]));
}

function CodeBlock<M>(
	h: Html.H<M>,
	block: Markdown.CodeBlock,
	stored: HighlightedCode | undefined
) {
	const language = Option.getOrElse(block.language, () => PLAIN_LANGUAGE);

	return h.pre
		.attrs({
			class: `twinkleplop language-${language}`,
			"data-language": language,
		})
		.children(h.code.children(CodeLines(h, linesFor(block, stored))));
}

// The self-link the old renderer put after each heading's text. Hidden from
// screen readers and the tab order: the heading itself is the landmark.
function SelfLink<M>(h: Html.H<M>, id: string) {
	return h.a
		.attrs({
			href: `#${id}`,
			"aria-hidden": "true",
			class: "anchor-heading anchor-heading-link",
			tabindex: "-1",
		})
		.children("#");
}

function Heading<M, R>(
	h: Html.H<M>,
	level: Markdown.HeadingLevel,
	id: string | undefined,
	content: Markdown.InlineContent<M, R>
) {
	const children =
		id === undefined ? [...content] : [...content, SelfLink(h, id)];

	return Match.value(level).pipe(
		Match.when(1, () => h.h1.attr("id", id).children(children)),
		Match.when(2, () => h.h2.attr("id", id).children(children)),
		Match.when(3, () => h.h3.attr("id", id).children(children)),
		Match.when(4, () => h.h4.attr("id", id).children(children)),
		Match.when(5, () => h.h5.attr("id", id).children(children)),
		Match.when(6, () => h.h6.attr("id", id).children(children)),
		Match.exhaustive
	);
}

function Link<M, R>(
	h: Html.H<M>,
	link: Markdown.Link,
	content: Markdown.InlineContent<M, R>
) {
	const newTab = leavesSite(link.url);

	return h.a
		.attrs({
			target: newTab ? "_blank" : undefined,
			rel: newTab ? "noopener noreferrer" : undefined,
			href: link.url,
			title: Option.getOrUndefined(link.title),
		})
		.children(content);
}

// The post body in a `div.post-body`. `content.toc[i]` names the i-th
// heading and `content.code[i]` colours the i-th code block, both counted
// in reading order (src/posts/content.ts), which is the order the views run.
export function PostBody<M>(h: Html.H<M>, content: PostContent) {
	let headings = 0;

	const views: Partial<Markdown.Views<M>> = {
		Heading: (hh, heading, inline) => {
			const entry = content.toc[headings];
			headings += 1;

			return Heading(hh, heading.level, entry?.id, inline);
		},
		Link: (hh, link, inline) => Link(hh, link, inline),
		CodeBlock: (hh, block, occurrence) =>
			CodeBlock(hh, block, content.code[occurrence]),
	};

	return Markdown.view(h, content.doc, { views }).class("post-body mt-10");
}
