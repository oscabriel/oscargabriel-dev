// Read and write the site's blog posts from the terminal. Posts come down as
// markdown files with a small frontmatter block, get edited like any file,
// and go back up through the same admin API the browser editor uses.
//
//   bun run posts list
//   bun run posts pull my-post            # writes posts/my-post.md
//   bun run posts pull --all
//   bun run posts push posts/my-post.md   # add --live if the post is published
//   bun run posts publish my-post         # a slug or a pulled file
//   bun run posts unpublish my-post
//   bun run posts media                   # the media library, for headerImageId
//   bun run posts upload cover.webp --alt="What the image shows"
//   bun run posts rerender                # render every stored body again
//
// A file without an `id` creates a new draft when pushed. Each push sends the
// `updatedAt` from the file, so it fails if the post changed on the site since
// the pull; pull again, or pass --force to overwrite.
//
// It talks to the admin API (src/api/admin-api.ts) at https://oscargabriel.dev
// with the Access service token in CF_ACCESS_CLIENT_ID and
// CF_ACCESS_CLIENT_SECRET. `--url=http://127.0.0.1:3005` (or POSTS_URL) aims it
// at `bun run dev` instead, which needs no token.
//
// `rerender` renders every post's stored body again with the current
// renderer, filling the `doc` and `code` columns. Run it once after the deploy
// that adds them (see docs/research/effect-ui-migration-log.md).

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import * as Effect from "effect/Effect";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { AdminApi } from "@/api/admin-api";
import { AccessDenied } from "@/domain/access";
import type {
	AdminPost,
	AdminPostSummary,
	PostDraft,
	PostUpdate,
} from "@/domain/post";
import {
	PostChanged,
	PostIdNotFound,
	SlugTaken,
	UnsupportedMarkdown,
} from "@/domain/post";
import { SLUG } from "@/posts/slug";

type AdminClient = HttpApiClient.ForApi<typeof AdminApi>;

type Fields = PostDraft;

const DEFAULT_URL = "https://oscargabriel.dev";
const POSTS_DIR = "posts";

// The file's view of a post: the editable fields, plus where it came from.
interface PostFile {
	id: number | undefined;
	status: string | undefined;
	// Unix seconds, as of the last pull or push.
	updatedAt: number | undefined;
	fields: Fields;
}

// A mistake the person running the command can fix; printed without a trace.
// Thrown and caught in plain async code, never in an Effect.
// oxlint-disable-next-line effecttsgo/extends-native-error
class UsageError extends Error {
	override name = "UsageError";
}

function say(line: string) {
	process.stdout.write(`${line}\n`);
}

function warn(line: string) {
	process.stderr.write(`${line}\n`);
}

// ── Files ────────────────────────────────────────────────────────────────

const FRONTMATTER = /^---\n(?<head>[\s\S]*?)\n---\n?/u;
const FRONTMATTER_LINE = /^(?<key>[A-Za-z]+):\s*(?<value>.*)$/u;
const LEADING_BLANK_LINES = /^\n+/u;
const TRAILING_NEWLINES = /\n+$/u;
const CRLF = /\r\n/gu;

// Values are written as JSON, which is also YAML, so quotes and colons in a
// title survive. Text may be bare words too: `title: My post` reads as
// "My post", and `title: 2024` as the text "2024".
const Text = Schema.Union([
	Schema.fromJsonString(Schema.String),
	Schema.String,
]);

const WholeNumber = Schema.fromJsonString(Schema.Int);

const Frontmatter = Schema.Struct({
	id: Schema.optionalKey(WholeNumber),
	slug: Text.check(
		Schema.isPattern(SLUG, {
			message:
				"slug should be lowercase words joined by single hyphens, like my-first-post",
		})
	),
	title: Text.check(Schema.isNonEmpty({ message: "title is empty" })),
	summary: Schema.optionalKey(Text),
	headerImageId: Schema.optionalKey(
		Schema.fromJsonString(Schema.NullOr(Schema.Int))
	),
	headerImageCaption: Schema.optionalKey(
		Schema.Union([Schema.fromJsonString(Schema.NullOr(Schema.String)), Text])
	),
	status: Schema.optionalKey(Text),
	updatedAt: Schema.optionalKey(WholeNumber),
});

function unixSeconds(date: Date): number {
	return Math.floor(date.getTime() / 1000);
}

function normalizeBody(body: string): string {
	return body.replace(LEADING_BLANK_LINES, "").replace(TRAILING_NEWLINES, "");
}

function renderFile(file: PostFile): string {
	const { fields } = file;

	const lines = [
		file.id === undefined ? undefined : `id: ${file.id}`,
		`slug: ${JSON.stringify(fields.slug)}`,
		`title: ${JSON.stringify(fields.title)}`,
		`summary: ${JSON.stringify(fields.summary)}`,
		`headerImageId: ${JSON.stringify(fields.headerImageId)}`,
		`headerImageCaption: ${JSON.stringify(fields.headerImageCaption)}`,
		file.status === undefined
			? undefined
			: `status: ${JSON.stringify(file.status)}`,
		file.updatedAt === undefined
			? undefined
			: "# The version this file is based on. Leave it; push updates it.",
		file.updatedAt === undefined ? undefined : `updatedAt: ${file.updatedAt}`,
	].filter((line) => line !== undefined);

	return `---\n${lines.join("\n")}\n---\n\n${normalizeBody(fields.body)}\n`;
}

// Reads `key: value` lines into raw strings for the schema. Comment lines and
// empty values are skipped, so `summary:` with nothing after it is unset.
function readHead(head: string): Map<string, string> {
	const raw = new Map<string, string>();

	for (const line of head.split("\n")) {
		const groups = FRONTMATTER_LINE.exec(line.trim())?.groups;
		const value = groups?.value?.trim() ?? "";

		if (groups?.key !== undefined && value !== "") {
			raw.set(groups.key, value);
		}
	}

	return raw;
}

function parseFile(text: string, where: string): PostFile {
	const normalized = text.replaceAll(CRLF, "\n");
	const match = FRONTMATTER.exec(normalized);

	if (match === null) {
		throw new UsageError(
			`${where}: no frontmatter. The file must start with a --- block.`
		);
	}

	const decoded = Schema.decodeUnknownResult(Frontmatter, { errors: "all" })(
		Object.fromEntries(readHead(match.groups?.head ?? ""))
	);

	if (Result.isFailure(decoded)) {
		throw new UsageError(`${where}: ${decoded.failure.message}`);
	}

	const head = decoded.success;

	return {
		id: head.id,
		status: head.status,
		updatedAt: head.updatedAt,
		fields: {
			slug: head.slug,
			title: head.title,
			summary: head.summary ?? "",
			body: normalizeBody(normalized.slice(match[0].length)),
			headerImageId: head.headerImageId ?? null,
			headerImageCaption: head.headerImageCaption ?? null,
		},
	};
}

function fromSaved(post: AdminPost): PostFile {
	return {
		id: post.id,
		status: post.status,
		updatedAt: unixSeconds(post.updatedAt),
		fields: {
			slug: post.slug,
			title: post.title,
			summary: post.summary,
			body: post.body,
			headerImageId: post.headerImageId,
			headerImageCaption: post.headerImageCaption,
		},
	};
}

function sameFields(a: Fields, b: Fields): boolean {
	return (
		a.slug === b.slug &&
		a.title === b.title &&
		a.summary === b.summary &&
		normalizeBody(a.body) === normalizeBody(b.body) &&
		a.headerImageId === b.headerImageId &&
		a.headerImageCaption === b.headerImageCaption
	);
}

async function readPostFile(file: string): Promise<PostFile> {
	return parseFile(await readFile(file, "utf-8"), file);
}

// ── The API ──────────────────────────────────────────────────────────────

const ACCESS_HELP =
	"Set CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET in .env.local to the agent token " +
	"(`bun x varlock run --inject vars -- alchemy state read oscargabriel-dev/prod/AgentToken`), " +
	"or pass --url=http://127.0.0.1:3005 to use the dev server.";

interface AccessHeaders {
	readonly "cf-access-client-id": string;
	readonly "cf-access-client-secret": string;
}

const REDIRECTION_FIRST = 300;
const REDIRECTION_END = 400;

// Access answers a missing or wrong token with a redirect to its login page
// or an HTML error, neither of which the API client can read. Say what
// happened instead. A defect, so it reaches `main` as the UsageError itself.
function refuseAccessPages(response: HttpClientResponse.HttpClientResponse) {
	const isJson = response.headers["content-type"]?.includes("json") ?? false;

	const isRedirect =
		response.status >= REDIRECTION_FIRST && response.status < REDIRECTION_END;

	const isOk = response.status < REDIRECTION_FIRST;

	return isRedirect || (!isOk && !isJson)
		? Effect.die(
				new UsageError(
					`Cloudflare Access turned the request away (HTTP ${response.status}). ${ACCESS_HELP}`
				)
			)
		: Effect.void;
}

// The service token's headers, or none when it isn't set (the dev server needs
// none).
function accessHeaders(): Readonly<Partial<AccessHeaders>> {
	const clientId = process.env.CF_ACCESS_CLIENT_ID ?? "";
	const clientSecret = process.env.CF_ACCESS_CLIENT_SECRET ?? "";

	if (clientId === "" || clientSecret === "") {
		return {};
	}

	return {
		"cf-access-client-id": clientId,
		"cf-access-client-secret": clientSecret,
	};
}

// A redirect is answered, not followed, so Access's login page is noticed.
const NoRedirects = FetchHttpClient.layer.pipe(
	Layer.provide(
		Layer.succeed(FetchHttpClient.RequestInit, { redirect: "manual" })
	)
);

async function connect(baseUrl: string): Promise<AdminClient> {
	const headers = accessHeaders();

	return await Effect.runPromise(
		HttpApiClient.make(AdminApi, {
			baseUrl: new URL(baseUrl).origin,
			transformClient: (client) =>
				client.pipe(
					HttpClient.mapRequest(HttpClientRequest.setHeaders(headers)),
					HttpClient.transformResponse(Effect.tap(refuseAccessPages))
				),
		}).pipe(
			// This script is its own entry point.
			Effect.provide(NoRedirects)
		)
	);
}

// Runs one API call. A failure rejects with the API's own error (PostChanged,
// SlugTaken and so on), for the commands to explain.
async function call<A, E>(effect: Effect.Effect<A, E>): Promise<A> {
	return await Effect.runPromise(effect);
}

function findBySlug(
	posts: readonly AdminPostSummary[],
	slug: string
): AdminPostSummary {
	const post = posts.find((candidate) => candidate.slug === slug);

	if (post === undefined) {
		throw new UsageError(
			`No post has the slug "${slug}". \`bun run posts list\` shows them all.`
		);
	}

	return post;
}

// ── Commands ─────────────────────────────────────────────────────────────

interface Options {
	args: string[];
	flags: Set<string>;
	values: Map<string, string>;
}

type Command = (client: AdminClient, options: Options) => Promise<void>;

function formatDate(date: Date | null): string {
	return date === null ? "not yet" : date.toISOString().slice(0, 10);
}

async function list(client: AdminClient, { flags }: Options) {
	const posts = await call(client.posts.list());

	if (flags.has("json")) {
		say(JSON.stringify(posts, null, 2));

		return;
	}

	for (const post of posts) {
		say(
			[
				String(post.id).padStart(3),
				post.status.padEnd(9),
				`updated ${formatDate(post.updatedAt)}`,
				post.slug,
			].join("  ")
		);
	}
}

async function pullOne(
	client: AdminClient,
	id: number,
	out: string,
	force: boolean
) {
	const post = await call(client.posts.byId({ params: { id } }));
	const text = renderFile(fromSaved(post));

	if (!force && existsSync(out)) {
		const current = await readFile(out, "utf-8");

		if (current !== text) {
			warn(
				`${out} already exists and differs from the site. Push it first, or pull with --force to replace it.`
			);
			process.exitCode = 1;

			return;
		}
	}

	await mkdir(path.dirname(out), { recursive: true });
	await writeFile(out, text);
	say(`pulled ${post.slug} (${post.status}) to ${out}`);
}

async function pull(client: AdminClient, { args, flags, values }: Options) {
	const posts = await call(client.posts.list());
	const slugs = flags.has("all") ? posts.map((post) => post.slug) : args;

	if (slugs.length === 0) {
		throw new UsageError("Name a slug to pull, or pass --all.");
	}

	const out = values.get("out");

	if (out !== undefined && slugs.length > 1) {
		throw new UsageError("--out only works when pulling one post.");
	}

	const wanted = slugs.map((slug) => findBySlug(posts, slug));
	await Promise.all(
		wanted.map(async (post) => {
			await pullOne(
				client,
				post.id,
				out ?? path.join(POSTS_DIR, `${post.slug}.md`),
				flags.has("force")
			);
		})
	);
}

async function pushNew(client: AdminClient, file: string, local: PostFile) {
	const saved = await call(client.posts.create({ payload: local.fields }));
	await writeFile(file, renderFile(fromSaved(saved)));
	say(`created draft ${saved.slug} (id ${saved.id}); ${file} now has its id`);
}

async function pushOne(client: AdminClient, file: string, flags: Set<string>) {
	const local = await readPostFile(file);

	if (local.id === undefined) {
		await pushNew(client, file, local);

		return;
	}

	const force = flags.has("force");

	if (local.updatedAt === undefined && !force) {
		throw new UsageError(
			`${file} has an id but no updatedAt, so there's no telling what it would overwrite. Pull it again, or push with --force.`
		);
	}

	const remote = await call(client.posts.byId({ params: { id: local.id } }));

	if (sameFields(local.fields, remote)) {
		say(`${remote.slug}: no changes`);

		return;
	}

	// Saving a published post changes the live page at once; make that a choice.
	if (remote.status === "published" && !flags.has("live")) {
		throw new UsageError(
			`${remote.slug} is published, so pushing changes the live page right away. Run again with --live to do that.`
		);
	}

	// The file's `updatedAt` is the conflict base: the save fails with
	// PostChanged if the post moved on since. --force leaves it out.
	const update: PostUpdate =
		force || local.updatedAt === undefined
			? local.fields
			: { ...local.fields, baseUpdatedAt: local.updatedAt };

	const saved = await call(
		client.posts.update({ params: { id: local.id }, payload: update })
	);

	await writeFile(file, renderFile(fromSaved(saved)));
	say(
		saved.status === "published"
			? `${saved.slug}: saved, and live`
			: `${saved.slug}: saved as a draft`
	);
}

// Returns why one file failed instead of throwing, so one bad file doesn't
// stop the rest.
async function pushOrExplain(
	client: AdminClient,
	file: string,
	flags: Set<string>
): Promise<string | undefined> {
	try {
		await pushOne(client, file, flags);

		return undefined;
	} catch (error) {
		if (error instanceof PostChanged) {
			return `${file}: the post changed on the site since this file was pulled. Pull it again (with --out to compare), or push with --force to overwrite it.`;
		}

		if (error instanceof SlugTaken) {
			return `${file}: another post already uses that slug.`;
		}

		if (error instanceof UnsupportedMarkdown) {
			return `${file}: the body has Markdown the site can't render, at line ${error.line} of the body: ${error.message}`;
		}

		if (error instanceof UsageError) {
			return error.message;
		}

		throw error;
	}
}

async function push(client: AdminClient, { args, flags }: Options) {
	if (args.length === 0) {
		throw new UsageError("Name a file to push, like posts/my-post.md.");
	}

	const failures = await Promise.all(
		args.map(async (file) => await pushOrExplain(client, file, flags))
	);

	for (const failure of failures) {
		if (failure !== undefined) {
			warn(failure);
			process.exitCode = 1;
		}
	}
}

// A target is a slug, or a pulled file. A file must match what's on the site,
// since publishing publishes the saved post, not the file.
async function resolveTarget(client: AdminClient, target: string) {
	if (!target.endsWith(".md")) {
		const { id } = findBySlug(await call(client.posts.list()), target);

		return { id, file: undefined };
	}

	const local = await readPostFile(target);

	if (local.id === undefined) {
		throw new UsageError(`${target} has no id yet. Push it first.`);
	}

	const remote = await call(client.posts.byId({ params: { id: local.id } }));

	if (!sameFields(local.fields, remote)) {
		throw new UsageError(
			`${target} has changes that aren't on the site yet. Push it first.`
		);
	}

	return { id: local.id, file: { path: target, post: local } };
}

async function setStatus(
	client: AdminClient,
	{ args }: Options,
	status: "published" | "draft"
) {
	const [target] = args;

	if (target === undefined) {
		throw new UsageError("Name a slug or a pulled file.");
	}

	const { id, file } = await resolveTarget(client, target);

	const result =
		status === "published"
			? await call(client.posts.publish({ params: { id } }))
			: await call(client.posts.unpublish({ params: { id } }));

	if (file !== undefined) {
		await writeFile(
			file.path,
			renderFile({ ...file.post, status: result.status })
		);
	}

	say(
		result.status === "published"
			? `published ${target} (dated ${formatDate(result.publishedAt)})`
			: `unpublished ${target}; it's a draft again`
	);
}

async function media(client: AdminClient, { flags }: Options) {
	const files = await call(client.media.list());

	if (flags.has("json")) {
		say(JSON.stringify(files, null, 2));

		return;
	}

	for (const file of files) {
		say(
			`${String(file.id).padStart(3)}  ${file.key}  ${JSON.stringify(file.alt ?? "")}`
		);
	}
}

async function upload(client: AdminClient, { args, values }: Options) {
	const [source] = args;
	const alt = values.get("alt") ?? "";

	if (source === undefined || alt.trim() === "") {
		throw new UsageError(
			'Name an image and describe it: upload cover.webp --alt="What it shows"'
		);
	}

	const form = new FormData();

	form.append(
		"file",
		new File([await readFile(source)], path.basename(source))
	);
	form.append("alt", alt);

	const saved = await call(client.media.upload({ payload: form }));
	say(
		`uploaded ${source} as media ${saved.id}; set headerImageId: ${saved.id} to use it`
	);
}

// Renders every stored post again; safe to repeat. Posts whose body the
// parser rejects keep their old rendering and are listed.
async function rerender(client: AdminClient) {
	const report = await call(client.posts.rerender());

	say(`rendered ${report.rendered} posts`);

	for (const failure of report.failed) {
		warn(`${failure.slug} (id ${failure.id}): ${failure.message}`);
		process.exitCode = 1;
	}
}

function commandNamed(name: string): Command | undefined {
	switch (name) {
		case "list": {
			return list;
		}

		case "pull": {
			return pull;
		}

		case "push": {
			return push;
		}

		case "publish": {
			return async (client, options) => {
				await setStatus(client, options, "published");
			};
		}

		case "unpublish": {
			return async (client, options) => {
				await setStatus(client, options, "draft");
			};
		}

		case "media": {
			return media;
		}

		case "upload": {
			return upload;
		}

		case "rerender": {
			return rerender;
		}

		default: {
			return undefined;
		}
	}
}

function parseArgs(argv: readonly string[]): Options {
	const args: string[] = [];
	const flags = new Set<string>();
	const values = new Map<string, string>();

	for (const arg of argv) {
		if (!arg.startsWith("--")) {
			args.push(arg);
			continue;
		}

		const equals = arg.indexOf("=");

		if (equals === -1) {
			flags.add(arg.slice(2));
		} else {
			values.set(arg.slice(2, equals), arg.slice(equals + 1));
		}
	}

	return { args, flags, values };
}

function isTaggedError(error: unknown): error is Error & { _tag: string } {
	return (
		error instanceof Error && "_tag" in error && typeof error._tag === "string"
	);
}

async function main() {
	const [name = "help", ...rest] = process.argv.slice(2);
	const command = commandNamed(name);

	if (command === undefined) {
		say(
			"Commands: list, pull <slug…|--all>, push <file…>, publish <slug|file>, unpublish <slug|file>, media, upload <image> --alt=…, rerender"
		);
		say("Flags: --url=…, --force, --live, --json, --out=…");

		return;
	}

	const options = parseArgs(rest);
	// Varlock sets POSTS_URL to "" when .env.local leaves it empty.
	const fromEnv = process.env.POSTS_URL ?? "";

	const baseUrl =
		options.values.get("url") ?? (fromEnv === "" ? DEFAULT_URL : fromEnv);

	try {
		await command(await connect(baseUrl), options);
	} catch (error) {
		if (error instanceof UsageError) {
			warn(error.message);
		} else if (error instanceof AccessDenied) {
			warn(`The site didn't accept these credentials. ${ACCESS_HELP}`);
		} else if (error instanceof PostIdNotFound) {
			warn(`No post has the id ${error.id}.`);
		} else if (error instanceof UnsupportedMarkdown) {
			warn(
				`The body has Markdown the site can't render, at line ${error.line}: ${error.message}`
			);
		} else if (isTaggedError(error)) {
			// Any other API or transport error (UploadTooLarge, UnsupportedImage,
			// a network failure…) gets one line, as the oRPC CLI printed.
			warn(`${error._tag}: ${error.message}`);
		} else {
			throw error;
		}

		process.exitCode = 1;
	}
}

await main();
