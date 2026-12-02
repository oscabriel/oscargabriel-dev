# Effect UI migration log

Handoff notes between the phases of the TanStack Start + React → Effect + Effect UI rewrite on branch `effect-ui-rewrite`. The plan is `docs/research/effect-ui-rewrite.md`. Each phase appends a section: what it built, decisions, deviations from the plan, known gaps, and what the next phase must know. Nothing is committed; every phase leaves its changes in the working tree.

Scratch artifacts live in the session scratchpad `/tmp/claude-1000/-home-oscargabriel-Developer-projects-oscargabriel-dev/a130b5ad-6336-41f8-97dd-a6bf8200eaac/scratchpad/` (written `$S` below). A reboot can clear it.

---

## Phase 1: Foundation and tooling (plan phases 0 and 1), 2026-12-01

### Baseline of the current TanStack site (taken before any change)

- Screenshots in `$S/baseline/`, viewport-only (not full page), light theme unless named: `{home,blog,projects,cv,gallery,watching,admin}-{desktop,phone}-light.png`, `post-alchemy-{desktop,phone}-light-{top,code}.png` (`/blog/a-tour-of-alchemy-through-better-t-stack`, top of page and scrolled to the first code block), `post-missing-{desktop,phone}-light.png` (`/blog/does-not-exist`), `admin-post-1-editor-{desktop,phone}-light.png` (`/admin/posts/1`), and dark: `home-desktop-dark.png`, `post-alchemy-desktop-dark-{top,code}.png`. Desktop is 1280×800, phone 390×844, taken with the T3 preview tab in an incognito profile with `prefers-color-scheme` forced. The TanStack Devtools button (bottom right) appears in every dev screenshot; it is not part of the design.
- Server HTML in `$S/baseline/head/`: `<name>.head.html` (the `<head>` only), `<name>.full.html` and `<name>.headers.txt` for `/`, `/blog`, the alchemy post, `/projects`, `/cv`, `/gallery`, `/watching`, `/blog/does-not-exist`, `/admin` and `/admin/posts/1`. Status codes: all 200 except `/blog/does-not-exist`, which is **404**. The missing-post page renders "No such page / There's no post at this address…" inside the book layout and its `<title>` is just "Oscar Gabriel".
- Admin in dev: `alchemy.run.ts` sets `dev.access.identity.email = "dev@localhost"`, which `alchemy dev` exposes as `ALCHEMY_DEV_ACCESS`; `src/admin/access.ts` accepts it, so `/admin` and `/api/admin/*` work locally with no login. Admin is client-only today (the server `<head>` for `/admin` is a bare shell).

### Posts and the Markdown parser

- The dev D1 (stage `dev`) holds 6 posts, all published: ids 1–6, slugs `a-tour-of-alchemy-through-better-t-stack`, `ai-tricked-me-into-learning-to-code`, `oss-has-a-skill-issue`, `skeletons-in-my-codebase`, `tanstacks-open-ai-sdk`, `two-brains-are-better`. Pulled with `bun run posts pull <slug> --url=http://127.0.0.1:3005 --out=$S/posts-dev/<slug>.md` (the script refuses `--out` with `--all`, so one call per slug). The repo's `posts/` folder (gitignored; holds `im-glad-ill-never-be-a-web-developer.md` and `long-live-the-terminal.md`, which are not in dev D1) was not touched.
- `$S/parse-check/parse-posts.ts` runs `MarkdownParser.parseMarkdown` from `@effect/ui/html` over each body (frontmatter stripped; on a rejection it blanks the line and retries to find every problem). Run it from the repo root: `bun $S/parse-check/parse-posts.ts <dir> <report.json>`.
- **Result: all 6 dev posts and both local `posts/*.md` files parse with no rejections** (block counts 23–162). Reports: `$S/parse-check/report-dev.json`, `$S/parse-check/report-repo-posts.json`.
- **Not checked: prod D1.** The hard rules forbid `bun run posts` without `--url=http://127.0.0.1:3005`. Whether dev D1 matches prod is unknown. Before cutover, someone allowed to read prod must run the same script over a prod pull. No owner issue is open from this phase.

### Pins and install

- `package.json`: `@effect/ui` and `@effect/ui-kit` (dependencies) and `@effect/ui-devtools` (devDependency) at `https://pkg.pr.new/Effect-TS/ui/@effect/<name>@9a74c82`; `alchemy`, `@alchemy.run/cloudflare`, `@alchemy.run/frontend-frameworks`, `@alchemy.run/drizzle` at the `pkg.alchemy.run/.../-/<sha256>.tgz` URLs that `branch:main` resolved to (listed in `docs/issues/0001-effect-ui-preview-pins.md`). The four tarballs pin each other by the same URLs and peer on `effect ~4.1.7`. The `frontend-frameworks` tarball has `dist/effect-ui/cloudflare.js` matching `virtual:@effect/ui/server`; the `cloudflare` tarball has `Website/EffectUI`.
- `"overrides": { "effect": "4.1.7" }`. Verified one copy: `bun pm ls --all | grep ' effect@'` shows only `effect@4.1.7`, and `bun.lock` has a single `effect@4.1.7` entry.
- Every remaining `^` range in `package.json` was pinned to the exact version already installed (no version moved). New: `@types/bun@1.4.5`. Oxlint moved **down** to `oxlint@1.95.0` and `@oxlint/plugins@1.95.0` (the newest `@effect/tsgo@0.74.1` supports; it supports 1.93–1.95), `oxlint-tsgolint@7.0.2009` stays. Ultracite 8.3.2 peers on `oxlint ^1.95.0`, so it is satisfied.
- `node_modules/@effect/ui/AGENTS.md` exists (76 KB): read it before writing UI code.
- The old site runs unchanged on the Alchemy preview: `bun run dev` started, every page returned the same status as the baseline, and every page's server `<head>` is **byte-identical** to the baseline (`$S/after-head/` vs `$S/baseline/head/`). `/media/*`, the admin oRPC API (`bun run posts list --url=…`), GitHub stats (KV) and the Letterboxd page all worked. Post page and CV checked in the browser and match the baseline screenshots.
- `docs/issues/0001-effect-ui-preview-pins.md`: the pins, why, risks, the `virtual:@effect/ui/*` vs `virtual:effect/ui/*` trap, and the exit plan.

### Tooling

- `tsconfig.json`: `exactOptionalPropertyTypes: true`; `types` gains `"bun"` (for `bun:test`; it coexists with `@cloudflare/workers-types` with no type errors today, but it does put Bun globals in scope for Worker code too); `allowedUnstableApis` gains `effect/http-api` and `effect/jose` for phase 2. Fallout fixed: `alchemy.run.ts` (`domain: … : null` instead of `undefined`; Alchemy treats `null` as no domain), `vite.config.ts` (`server: {}` instead of `undefined`), `src/components/table-of-contents.tsx` and `src/routes/_book.cv.tsx` (optional props typed `| undefined`). The server code in `src/posts`, `src/media`, `src/github`, `src/watching`, `src/db`, `src/admin`, `src/rpc` and `scripts` needed no change for the flag itself.
- `prepare` is now `effect-tsgo patch --typescript --oxlint`, so Oxlint gets the `effecttsgo/*` rules (patched native binding, tsgolint and the `oxlint` config types).
- `oxlint.config.ts`: extends `core, react, tanstack, shadcn, antiSlop` (React/TanStack/shadcn kept until the old UI is deleted) plus `@effect/tsgo/oxlint-presets` `recommended`; `options.denyWarnings: true` and `reportUnusedDisableDirectives: "error"`; the strict block supervillain uses (`crypto-random-uuid-in-effect`, `global-console-in-effect`, `global-date-in-effect`, `global-fetch-in-effect`, `global-json-in-effect`, `process-env-in-effect`, `effect-try-without-catch`, `extends-native-error`, `missing-concurrency-option`, `provide-merge-all-to-array`, `strict-effect-provide`, all `error`); `effecttsgo/schema-class-missing-brand: "off"` as supervillain has it; an override turning `effecttsgo/experimental-api-usage` off for `src/**`, `test/**` and `vite.config.ts`. Anti-slop rules beyond the existing 5 vendored Effect rules were **not** added (plan §5.3 suggests `no-conditional-spread`, `max-ternary-depth` via the `install-anti-slop` skill; left for a later phase).
- Code changed to satisfy the new rules (behaviour kept): `src/github/github.ts` and `src/watching/letterboxd.ts` read KV as text and decode/encode with `Schema.fromJsonString(...)` instead of `cache.get(…, "json")` / `JSON.stringify`, wrap KV calls in `Effect.tryPromise({ try, catch })` with a file-local `Data.TaggedError` (`RepoCacheError`, `DiaryCacheError`) that is still swallowed (best-effort cache), and the two cache writes run with `{ concurrency: "unbounded" }`. Stored JSON is the same shape, so existing KV entries still decode. `src/posts/admin-posts.ts` builds the conflict-check `Date` with `DateTime.toDateUtc(DateTime.makeUnsafe(...))`. `UnsupportedImage`'s field is renamed `name` → `fileName` (it shadowed `Error.name`). Disable directives with reasons in `src/rpc/base.ts`, `src/rpc/router.ts` (oRPC glue, deleted in phase 2) and `scripts/posts.ts` (`UsageError extends Error`, rewritten in phase 2).
- The previously uncommitted change in `tools/oxlint/anti-slop/effect/shared/tagged-values.ts` (`ESTree.ObjectMethodProperty`, a type only `@oxlint/plugins@1.96` has) was reverted to `ESTree.ObjectProperty` because of the move to 1.95; the file now equals HEAD.
- Tests: `"test": "bun test"`, one suite `test/slug.test.ts` (3 passing tests over `src/posts/slug.ts`). `bunfig.toml` unchanged (`env = false`); no preload yet.
- CI: `.github/workflows/ci.yml`, one `check` job: `bun install --frozen-lockfile`, `bun run check`, `bun run typecheck`, `bun test`. No deploy job. Action SHAs copied from supervillain's `ci.yml`. Not run on GitHub (nothing pushed).
- `bun x oxfmt docs` reformatted `docs/research/effect-ui-rewrite.md` (formatting only) because `bun run check` covers Markdown.

### `cloudflare:workers` is now imported lazily (plan §4.2)

- `src/env.ts` no longer imports `cloudflare:workers` at module load. It exports `loadWorkerEnv(): Promise<WebsiteEnv>` (dynamic `import("cloudflare:workers")`, cached by the module system) for plain async code, and `WorkerEnv`, a `Context.Service<WorkerEnv, WebsiteEnv>` whose `layer` runs that import, for Effect code. It types `env` by merging `WebsiteEnv` into the global `Cloudflare.Env` interface (lint disabled for that block, with the reason), so there is no cast.
- Callers: `Db.layer` now requires `WorkerEnv` (it builds `D1Client.layer({ db: env.DB })` inside `Layer.unwrap`); `GitHub`, `Letterboxd` and `MediaStore` `yield* WorkerEnv` in `make`; `verifyAdmin` (`src/admin/access.ts`) `yield* WorkerEnv` and decodes `ALCHEMY_DEV_ACCESS` from it (no more direct `cf.env`); `src/routes/media.$.ts` awaits `loadWorkerEnv()` per request. `src/rpc/base.ts` provides `WorkerEnv.layer` into the per-request `AppLayer`/`AdminLayer` and into `verifyAdmin`; `src/rpc/router.ts` into the Letterboxd layer. So `WorkerEnv` is still built per request, inside the same scope as the D1-backed services.
- Verified: `bun -e` imports `src/env.ts`, `src/db/db.ts`, `src/github/github.ts`, `src/watching/letterboxd.ts`, `src/media/media-store.ts`, `src/admin/access.ts`, `src/posts/admin-posts.ts` and `src/rpc/router.ts` outside workerd without error. Not checked under plain Node (the `@/` alias needs a resolver); the real proof is the Vite prerender build in the next phase.

### Final state of checks

- `bun run check` (Oxfmt + Oxlint with Effect rules, deny warnings): green.
- `bun run typecheck` (`tsc`, patched TS 7.0.2): green. It still prints Effect language-service _suggestions_ (`schemaClassMissingBrand`), which do not fail it.
- `bun test`: 3 pass.
- `bun install --frozen-lockfile`: no changes.
- No dev server is left running.

### What the next phase must know

- Write UI code against `@effect/ui`, `@effect/ui/html`, `@effect/ui-kit`, `@effect/ui-devtools`, never `effect/ui`. Virtual module ids are `virtual:@effect/ui/document` and `virtual:@effect/ui/server`.
- For server code reading bindings, `yield* WorkerEnv` and provide `WorkerEnv.layer` in the per-request scope; never import `cloudflare:workers` at the top of a module.
- `exactOptionalPropertyTypes` is on: Effect UI needs it. Write `field?: T | undefined` where `undefined` is passed explicitly.
- `func-style: ["error", "declaration"]` is still on. Effect UI views written as `const View = (h) => …` may trip it; re-check per plan §5.3 when the first views land (it was not tested here).
- `denyWarnings` is on, so any `effecttsgo` warning from the `recommended` preset fails `bun run check`. `effecttsgo/experimental-api-usage` is off only under `src/**`, `test/**` and `vite.config.ts`; code elsewhere (for example `scripts/`) that imports `@effect/ui` needs the override extended.
- `strict-effect-provide` is an error: provide layers once at the entry point (the Worker handler / per-request scope). The two disables in `src/rpc` go when oRPC goes.
- `bun test` is wired with `@types/bun`; for `ssr`/Play tests that need a DOM, add a `bunfig.toml` `[test] preload` (supervillain's `packages/site/test/preload.ts` is the model). Keep `env = false` in `bunfig.toml`.
- Prod post bodies have not been parsed (see above).

## Phase 2: Server and API (plan phases 2 and 3), 2026-12-01

### What was built

- **Domain schemas** (`src/domain/`, browser-safe, Schemas only): `post.ts` (`PostSummary`, `PublishedPost`, `AdminPost`, `AdminPostSummary`, `PostDraft`, `PostUpdate`, `PostStatusChange`, `RerenderReport`, `TocEntry`, `CodeSpan`, `HighlightedCode`, `PostContent`, and the errors), `media.ts` (`MediaFile`, `UnsupportedImage`, `UploadTooLarge`, `InvalidUpload`), `project.ts`, `diary.ts`, `access.ts` (`AdminIdentity` = `Author | Agent`, `CurrentAdmin`, `AccessDenied`).
- **APIs** (`src/api/`): `PublicApi` (`public-api.ts`, prefix `/api`) and `AdminApi` (`admin-api.ts`, prefix `/api/admin`, middleware `AdminAccess`). Every oRPC procedure has an endpoint:

  | oRPC | HttpApi | Errors (status) |
  | --- | --- | --- |
  | `posts.list` | `GET /api/posts` |  |
  | `posts.bySlug` | `GET /api/posts/:slug` | `PostNotFound` 404 |
  | `projects.list` | `GET /api/projects` |  |
  | `watching.list` | `GET /api/watching` |  |
  | `admin posts.listAll` | `GET /api/admin/posts` | `AccessDenied` 401 on every admin endpoint |
  | `admin posts.byId` | `GET /api/admin/posts/:id` | `PostIdNotFound` 404 |
  | `admin posts.save` (no id) | `POST /api/admin/posts` | `SlugTaken` 409, `UnsupportedMarkdown` 422 |
  | `admin posts.save` (id) | `PUT /api/admin/posts/:id` | `PostIdNotFound` 404, `PostChanged` 412, `SlugTaken` 409, `UnsupportedMarkdown` 422 |
  | `admin posts.publish` / `unpublish` | `POST /api/admin/posts/:id/publish` / `/unpublish` | `PostIdNotFound` 404 |
  | `admin posts.delete` | `DELETE /api/admin/posts/:id` | `PostIdNotFound` 404 |
  | (new) | `POST /api/admin/posts/rerender` |  |
  | `admin media.list` | `GET /api/admin/media` |  |
  | `admin media.upload` | `POST /api/admin/media` (multipart: `file`, `alt`) | `UnsupportedImage` 415, `UploadTooLarge` 413, `InvalidUpload` 400 |

  Admin bodies are capped at `MAX_BODY_BYTES` (5 MiB, `src/media/limits.ts`): a `Content-Length` over it is a 413 `UploadTooLarge` before anything is read. Uploads are read with `HttpApiSchema.asMultipartStream({ maxParts: 2, maxFileSize, maxTotalSize })` (the buffered mode writes parts to a `FileSystem`, which is a no-op in Workers), and the image type is still sniffed from the bytes (`src/media/sniff.ts`).

- **Server** (`src/server/`):
  - `request-services.ts`: `perRequest(layer)` builds a Layer in the request's scope with a fresh memo map (`HttpRouter.provideRequest` builds once, so it cannot be used for D1). `PublicServices` and `AdminServices` are `HttpApiMiddleware`s that provide `Posts | Projects | Letterboxd` and `AdminPosts | MediaStore` per request; `layerFrom(layer)` takes any Layer (tests pass fakes), `layer` is production.
  - `access.ts`: the `AdminAccess` implementation. `AccessSettings` (per-request Access config from the Worker env, including the `ALCHEMY_DEV_ACCESS` bypass), `AccessKeys` (one `Jwks.makeRemote` per team for the isolate, `FetchHttpClient` with `redirect: "manual"`), `verifyAdmin` (`Jwt.verifyWithKeySet`, RS256, issuer = team domain, audience = `ACCESS_AUD`), `AdminAccessLive`, `AdminAccessLayer`, `WebCryptoSignature`. Same decisions as the old `src/admin/access.ts`: dev bypass first; empty team or audience → denied "Access is not configured"; missing header → denied; a string `email` must equal `ADMIN_EMAIL` (author); otherwise `common_name` must equal a non-empty `ACCESS_AGENT_CLIENT_ID` (agent); otherwise denied. All denials are 401 `AccessDenied { reason }`.
  - `body-limit.ts` (`AdminBodyLimit`), `api.ts` (`ServerPublicApi`, `ServerAdminApi`), `public-handlers.ts`, `admin-handlers.ts`.
  - `media-route.ts`: `GET /media/*`, same R2 behaviour and headers as `src/routes/media.$.ts` (404 "Not found", `etag`, `cache-control: public, max-age=86400`, `x-content-type-options: nosniff`, 304 on a matching `If-None-Match`, D1 type lookup for octet-stream objects). `WorkerEnv` comes from `mediaRouteEnv(layer)`, a per-request router middleware.
  - `ingest-route.ts`: `/ingest/*`, same allowlist as `src/routes/ingest.$.ts` (POST `/e/`, `/i/v0/e/`, `/batch/`; GET/HEAD `/static/*`, `/array/*` to the assets host; anything else 404) and the same header rules (drops `host`, `cookie`, `authorization`, `cf-*`; `x-forwarded-for` from `cf-connecting-ip`; body buffered). Goes through `HttpClient` with trace propagation off; an unreachable PostHog is a 502.
  - `routes.ts`: **the export for the Shell phase.**
- **Content model**: `posts.doc` (JSON, `Markdown.encodeDocument` of the parsed body) and `posts.code` (JSON, one `HighlightedCode` per fenced block) next to `toc`, written by every save (`src/posts/content.ts` `renderPostContent`). `html` is still written (the TanStack pages read it) until the cleanup phase. A body the parser rejects fails the save with 422 `UnsupportedMarkdown { message, line }`. `code[i]` and `toc[i]` follow the i-th `CodeBlock` / `Heading` of a depth-first walk (into list items, block quotes, islands), so a view numbers them while it renders. Heading ids come from one `github-slugger` per document over the heading's plain text (text, inline code, emphasis, link text, image alt). Verified against the old renderer on the 6 dev posts and the 2 local `posts/*.md`: every toc entry (id, text, level) and every one of the 79 code blocks (text and per-character token class) match (`$S/p2/compare.ts`, "ALL MATCH").
- **Migration**: `src/db/migrations/20261202044526_slippery_butterfly/` (`ALTER TABLE posts ADD doc text; ALTER TABLE posts ADD code text;`, both nullable), generated with `bun x drizzle-kit generate --dialect sqlite --schema ./src/db/schema.ts --out ./src/db/migrations`; the `Drizzle.Schema` resource in `alchemy.run.ts` then reported `noop`. `bun run dev` applied it to the local dev D1 (checked read-only: `posts` has `doc` and `code`; all 6 rows have `doc` NULL).
- **CLI**: `scripts/posts.ts` now uses `HttpApiClient.make(AdminApi)` over `FetchHttpClient` (`redirect: "manual"`). Same commands, flags, file format and messages; the file's `updatedAt` is still sent as `baseUpdatedAt` unless `--force`; `CF-Access-Client-Id`/`-Secret` are sent when both env vars are set; a redirect or a non-JSON error is still reported as "Cloudflare Access turned the request away". New command: `rerender`.
- **Tests** (`bun test`, 39 tests in 7 files): `test/api/public.test.ts`, `test/api/admin.test.ts` (CRUD, 412 `PostChanged` via the client and a raw `PUT`, 409, 404, 422, 413 body cap, rerender), `test/server/access.test.ts` (author token, service token, wrong email, other service token, no agent configured, foreign key, wrong audience, wrong issuer, expired, missing, garbage, not configured, dev bypass, public API open), `test/posts/content.test.ts` (render on save: doc, code, toc, ids equal to the old renderer's, JSON round trip, rejected line), `test/server/media.test.ts` (upload, 415, 413, 400, serving, 304, D1 type fallback, 404), `test/server/ingest.test.ts`. They run the production routes, middleware and services through `HttpRouter.toWebHandler` with typed `HttpApiClient`s whose `fetch` is the handler. Only the edges are faked (`test/support/`): D1 over `bun:sqlite` with the real migrations, an in-memory R2, an empty KV, a local RS256 key in place of the team's key set, fixed Access configs, GitHub, Letterboxd and PostHog.

### `ServerRoutes`: what the Shell phase mounts

```ts
import { ServerRoutes } from "@/server/routes";
// ServerRoutes: Layer.Layer<never, never, HttpRouter.HttpRouter>
```

Merge it into the app layer that `entry.server.ts` exports (the Layer `HtmlServerVite` hands to `HttpRouter.toWebHandler`). It registers `/api/*`, `/api/admin/*`, `GET /media/*` and `/ingest/*`; page routes must not claim those paths. Building it touches no binding: `WorkerEnv` and every D1/R2-backed service are built per request, and `AccessKeys` fetches the key set on the first admin request, then keeps it for the isolate. Pieces for other compositions or tests: `ApiRoutes` (needs `PublicServices`, `AdminServices`, `AdminAccess`, `AdminBodyLimit`), `ApiMiddleware` (their production layers), `MediaRoute` + `mediaRouteEnv(layer)`, `IngestRoute` / `IngestRouteFrom` (any `HttpClient`). Effect UI pages read posts from `Posts` / `PublicApi` (`PublishedPost.content` is `{ doc, code, toc }`), not from `html`.

### Backfill: `doc` and `code` for existing posts

Rows saved before the columns existed have `doc` NULL. Readers cope: `Posts.bySlug` renders such a row on the fly (and logs a warning), so nothing breaks before the backfill. The backfill renders every stored body again and writes only `doc`, `code` and `toc` (`updatedAt` and `html` stay, so pulled files don't conflict); it is safe to repeat and lists bodies the parser rejects instead of failing:

- **Dev**: once the Shell phase mounts `ServerRoutes`, run `bun run dev`, then `bun run posts rerender --url=http://127.0.0.1:3005`. **Not run against dev D1 in this phase**: the routes are not mounted yet (the TanStack app still answers `/api/admin/*` with oRPC). It was run over HTTP against these routes on `127.0.0.1:3005` with a local D1 seeded with the 6 dev posts (`rendered 6 posts`, no failures).
- **Prod**: deploy (the migration applies with the D1 resource), then `bun run posts rerender` with the agent's `CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET`. Anything it lists under "failed" is a post whose wording would need changing, which is the owner's call (open issue).

### Decisions and deviations

- `posts.save` is split into `create` (POST) and `update` (PUT): REST-shaped, and the 404/412 cases only exist for updates.
- New errors beyond the four named: `PostNotFound` 404 (by slug), `UnsupportedMarkdown` 422, `UploadTooLarge` 413, `InvalidUpload` 400, `AccessDenied` 401.
- New endpoint and CLI command `rerender` (the backfill path).
- The services' zero-argument methods became Effect values (`Posts.listPublished`, `AdminPosts.listAll`, `AdminPosts.rerenderAll`, `MediaStore.list`) for the `lazy-effect` rule.
- File names under `src/api` and `src/domain` are kebab-case (`admin-api.ts`, `post.ts`): the lint's `filename-case` rule.
- `oxlint.config.ts`: `no-redeclare` is off (TypeScript already rejects a redeclared value, and a Schema and its type share a name). `tsconfig.json`: `allowedExperimentalApis: ["@effect/ui"]` (tsc failed on the language service's experimental warnings once `src/` imported `@effect/ui/html`), and `effect/crypto`, `effect/ByteSize` added to `allowedUnstableApis`.
- `jose` removed from `package.json`; `src/admin/access.ts` deleted. One `effect` (4.1.7) is installed.
- The oRPC routers and the TanStack UI still compile and work: `src/rpc/router.ts` reads `html` from D1 for the old post page, `src/rpc/admin-router.ts` keeps the old `save` input and calls `create`/`update`, and `src/rpc/base.ts` uses the new `verifyAdmin` through a `ManagedRuntime`. They go with the old UI.
- A chunked admin JSON body (no `Content-Length`) over the cap is stopped at 5 MiB but answers 500, not 413: `HttpApiBuilder` reads JSON bodies as a defect when they fail. A multipart one answers 413. Browsers and the CLI always send a length.

### Verification

- `bun run typecheck`, `bun run check`, `bun test` (39 pass): green.
- CLI over HTTP against the new routes (scratch server on `127.0.0.1:3005` over the test fakes, seeded with the dev posts): `list`, `pull`, `push` (refused without `--live`, saved with it), stale push → PostChanged message, `--force`, new file → draft and id written back, slug clash, raw HTML body → line reported, `publish` by slug, `unpublish` by file, `upload`, `media`, `rerender`, unknown slug. The Access-redirect message and the `CF-Access-Client-*` headers were not exercised against a real Access.
- `bun run dev`: migration applied to dev D1; the old pages answer 200 (`/`, `/blog`, `/blog/two-brains-are-better`, `/projects`, `/watching`, `/admin`). In a browser (T3 preview), the post page renders with its table of contents (now from the on-the-fly `content.toc`) and the admin editor loads post 6 with its header image. The dev server was stopped.
- Not done: Access verification against Cloudflare's real key set (only local keys in tests), and anything on prod.

### What the next phase must know

- Mount `ServerRoutes` (above) and delete `src/routes/api.rpc.$.ts`, `src/routes/api.admin.rpc.$.ts`, `src/routes/media.$.ts`, `src/routes/ingest.$.ts`, `src/rpc/`, and the oRPC packages with the TanStack UI. Then drop `html` from the save (`renderedColumns` in `src/posts/admin-posts.ts`) and, in the cleanup, the column and `src/posts/render.ts`.
- After mounting, run the dev backfill (`bun run posts rerender --url=http://127.0.0.1:3005`).
- Views render `PublishedPost.content`: walk `doc.blocks` depth first with a CodeBlock counter and a Heading counter; `code[i].lines` are `[text, type][]` spans, where `type` is the Twinkleplop class (`.tok.<type>`, the stylesheet from `@twinkleplop/theme-github`) and `""` is plain; give each heading `id={toc[i].id}`.
- The admin pages can call `HttpApiClient.make(AdminApi)` from the browser; uploads send `FormData` with `file` and `alt`.
- Prod post bodies are still unparsed (phase 1's open issue); `rerender` on prod will list any the parser rejects.

## Phase 3: App shell and deploy wiring (plan 4.2, 4.5, 4.6), 2026-12-01

The site now runs on Effect UI under `bun run dev`, with every URL. The TanStack app, its Vite plugins, React, oRPC and shadcn are gone. Home, gallery and the 404 page are full ports. The other pages are stubs with exact heads (title, description, Open Graph, canonical): blog index (titles and dates), post (title and date), projects and watching (names), CV (heading), admin (route echo).

### What was built

- **`vite.config.ts`**:
  - `htmlServer({ entry: "/src/entry.server.ts", serverOutDir: "dist/server", origin: "https://oscargabriel.dev" })` with `build.outDir: "dist/client"`, the layout Alchemy's `Website.EffectUI` expects.
  - Tailwind v4, `resolve.tsconfigPaths`, and `DevToolsVite.plugin()` only when `command === "serve"`.
  - A `transformIndexHtml` plugin that inlines `THEME_SCRIPT` (`src/theme/theme-script.ts`) as the first thing in `<head>`.
  - The `CADDY_DEV_HOST` server block, unchanged.
  - **Leak guard** (`serverOnlyGuard`): in `generateBundle` for the `client` environment, the build fails if any chunk holds `/node_modules/drizzle-orm/`, `/node_modules/@effect/sql-d1/`, `/src/server/`, `/src/db/` or `/src/env.ts`.
- **`alchemy.run.ts`**:
  - `Cloudflare.Website.EffectUI`. Every resource, binding, env var, Access app, service token, domain and policy is unchanged.
  - `assets.notFoundHandling: "404-page"`.
  - Under `alchemy dev` only (`Alchemy.ALCHEMY_DEV`), also `htmlHandling: "none"`. See the deviations for why.
- **`index.html`**:
  - The SSR template: charset, viewport, the stylesheet, the favicon, and preloads for `sun.webp`, `moon.webp` and `ink.webp` (crossorigin, for the mask). React used to emit the sun and moon preloads.
  - The `<!--app-html-->` marker inside `#app`.
  - The client entry.
  - `lang` comes from the head entries.
- **`src/entry.server.ts`**:
  - `export default Layer.mergeAll(ServerRoutes, PageRoutes(document))`.
  - `prerender = PRERENDERED_PATHS` (`/`, `/cv`, `/gallery`, `/404`), and it throws if that list is empty.
  - It imports no binding at load.
- **`src/server/pages.ts` (`PageRoutes`)**: `GET *`, after the API, media and ingest routes. It does what `HtmlServerHttp.layerHttp` does, with per-request services (`perRequest`):
  - It resolves the URL with `AppRoute.resolve`. A non-canonical URL (trailing slash) is a 301 to the printed route; a search param that fails to decode is a 302. Unknown search params such as `utm_*` are kept (checked: `/blog?utm_source=x` is 200).
  - It renders with `HtmlServer.renderToHtml(App, Router.props(AppRoute), { budget: "2 seconds" })`.
  - Status: 404 for the `NotFound` route and for a post whose slug the root's `post` query found missing (`model.missingSlug`); 200 otherwise.
  - Only Blog, Post, Projects and Watching build D1/KV services (`PublicContentLive` over `PublicServiceLayer`). Every other page gets `NoPublicContent`, which dies if called, so a prerender never reaches a binding.
  - **Prerender guard**: under `HtmlServer.Static`, an empty render or one with `failures` returns 500, which fails the build.
- **`src/entry.client.ts`**:
  - Decodes `#state` with `Schema.fromJsonString(Schema.Record(String, Unknown))`, and throws if `#app` or the state is missing.
  - Runs `HtmlHydrate.hydrateEffect`, awaits `adopted`, then starts PostHog with a lazy `import()` via `startAnalytics`.
  - Provides `BrowserRouter.layer` and `PublicContent.layerHttp` over `FetchHttpClient`.
  - DevTools come only from the Vite plugin.
- **Routes** (`src/routes.ts`):
  - `AppRoute`: Home, Blog, Post `:slug`, Projects, Cv, Gallery, Watching, Admin, AdminNewPost, AdminPost `:id` (an `Int`, so `/admin/posts/abc` falls through to 404 as before), NotFound `/*`.
  - Also `AdminRoute` (a subset), `isAdminRoute` and `PRERENDERED_PATHS`.
- **Root** (`src/app.ts`; lowercase because of the `filename-case` lint):
  - `App = AppNoDeps.pipe(Component.provide(GetPost.layer))`.
  - Model `{ route, phone, missingSlug }`.
  - Subscriptions: `Router.subscription` and `onMediaQuery("(width < 48rem)")`.
  - `ChangedRoute` calls `step.viewTransition()` only when `printPath` changed and the screen is not a phone.
  - The root's `post` query (GetPost, args from the Post route) has `onChange` → `MissedPost` when the result is `PostNotFound`.
  - Head: `siteHead()`, plus `adminHead("Admin")` on admin routes, because the admin page is `server: false`.
  - View: admin routes render `Component.lazy("AdminPage", …)` with the `AdminPending` / `AdminLoadFailed` fallback. Every other route renders the book grid: `Leaf` plus the page, keyed by `printPath`.
- **Leaf and view functions** (`src/components/`):
  - `leaf.ts`: Contents tabs with `aria-current` by prefix; the wordmark is current only at `/`. Elsewhere links, the introduction, and a `sections` slot (empty for now; the post phase fills it with the thumb index).
  - `drop-cap.ts`, `hover-hand.ts`, `sun-moon.ts`, `link-out.ts` (an `<a>` builder; external links get `_blank`, `noopener noreferrer` and the sr-only note via `forward`).
- **Theme** (`src/theme/`):
  - `theme-script.ts`: the inline IIFE, the storage key and the media query, with no imports.
  - `theme-toggle.ts` (`ThemeToggle`):
    - Model `{ dark: boolean | null }`.
    - `HtmlSubscription.onMediaQuery(DARK_QUERY)` follows the system. The `theme/FollowSystemTheme` Command applies the system theme unless an override is stored.
    - A click runs `theme/ChooseTheme`, which stores the choice only when it differs from the system and clears it when it matches.
    - `aria-pressed` and `title` appear only once the theme is known, so the server render claims no state.
- **Head** (`src/lib/head.ts`): `siteHead`, `pageHead({ title, description, path, ogType?, ogTitle? })`, `adminHead(title)` and `siteUrl` (home's canonical is the bare origin).
- **Queries** (`src/queries/`), the examples/domains pattern:
  - `PublicContent` service with `layerHttp`, over `HttpApiClient.make(PublicApi)`. Failures other than `PostNotFound` are logged and narrowed to `ContentUnavailable` (`src/domain/content.ts`).
  - The server implementation is `PublicContentLive` (`src/server/public-content.ts`), over Posts, Projects and Letterboxd.
  - `ListPosts`, `GetPost`, `ListProjects` and `GetDiary`, each `Query.Service` with `staleTime: "1 minute"` and `static layer` over `PublicContent`.
- **Styles** (`src/styles.css`):
  - `@import "shadcn/tailwind.css"` is dropped. The kit's presence attributes (`data-open`, `data-closed`, `data-checked`, `data-disabled`, `data-selected`) match Tailwind's built-in `data-*:` variants.
  - `data-horizontal` and `data-vertical` are re-declared against `data-orientation`.
  - `tw-animate-css` is kept (CSS only). Styled kit wrappers wait for the admin phase.
- **Config**:
  - `tsconfig.json`: `include` is `**/*.ts` only; `exclude` lists `node_modules`, `dist` and `.reference`; `jsx` is removed. `@effect/ui-devtools` is added to `allowedExperimentalApis` and `effect/reactivity` to `allowedUnstableApis`.
  - `oxlint.config.ts`: the react, tanstack and shadcn presets, the shadcn jsPlugin, the TanStack `only-throw-error` allowance and `react/function-component-definition` are dropped; `.reference/**` is ignored. `no-use-before-define` with `functions: false` is kept, re-justified for the mutually recursive walkers in `src/posts/content.ts`. `func-style: declaration` stays, so view functions are `function` declarations.
  - `oxfmt.config.ts`: `.reference/**` is ignored and the shadcn ignore is dropped.
- **Dependencies removed**:
  - React: react, react-dom, @types/react, @types/react-dom, @vitejs/plugin-react.
  - TanStack: all `@tanstack/react-*`, @tanstack/devtools-vite, @tanstack/router-cli.
  - oRPC: all `@orpc/*`.
  - UI: shadcn, @shadcn/lint, @base-ui/react, @phosphor-icons/react, class-variance-authority, cn.
  - Kept: `@tanstack/markdown`, because `src/posts/render.ts` still writes `html`.
  - `bun pm ls effect`: one copy, 4.1.7.

### `.reference/tanstack/` (not built, linted or formatted)

The TanStack app, kept to port from. Delete it in the cleanup phase.

- `src/routes/*` (every page and the old API, media and ingest routes)
- `src/router.tsx`, `src/routeTree.gen.ts`, `src/rpc/*`
- `src/admin/*`: post-editor, post-actions, header-image-field, post-preview
- `src/components/*.tsx`, including table-of-contents
- `src/components/ui/*` (the shadcn kit)
- `src/theme/theme.tsx`, `src/posts/post-article.tsx`, `src/lib/utils.ts`
- `tsr.config.json`, `components.json`
- The pre-migration `styles.css`, `vite.config.ts` and `alchemy.run.ts`

### Decisions and deviations

- **Dev serves `/` from the template unless `htmlHandling` is `"none"`.** Under `alchemy dev`, the Cloudflare asset worker asks Vite whether an HTML file exists, and Vite answers from the project root. `/` therefore matched `index.html`, the raw template with `<!--app-html-->` left in it. This happens with or without `notFoundHandling`. With `htmlHandling: "none"` in dev only, no path maps to an `.html` file and the Worker renders every page. Deploys keep the default, so `/`, `/cv` and `/gallery` are served from their prerendered files.
- **`notFoundHandling: "404-page"` with a Worker present.** In dev, unknown paths still reach the Worker, which renders the 404 page with status 404. It is unverified on Cloudflare whether the platform serves `404.html` without invoking the Worker for unmatched paths. If it does, `/blog`, posts, `/projects` and `/watching` would break. Check this on a non-prod deploy before prod. If it misbehaves, drop the setting: the Worker already answers 404s.
- **Missing post → 404**: the root, not the page, owns the status. The page also reads `GetPost`; the root provides `GetPost.layer`, so both share one cache entry and one fetch. The server reads `model.missingSlug` from `rendered.model`.
- **Admin**: the SSR shell is the root's `Component.lazy` fallback, `AdminPending`. The admin page is `Component.provide(Layer.empty, { server: false })`. The server still waited for the lazy module and emitted its head (`New post | Oscar Gabriel` on `/admin/posts/new`, matching the old route). The admin head is also set from the root for every admin route.
- **Theme without a MutationObserver**: the server never renders a theme, the inline script sets the class before first paint, and the toggle's Model starts `null` and learns the class through a Command. Effect UI leaves `<html>` classes alone.
- `PRERENDERED_PATHS` lives in `routes.ts`, so the server entry and tests share it.
- The CV is a heading-only stub, because its entries (`src/cv/cv.ts`) port with the public pages.

### Verification

- `bun run typecheck`, `bun run check` and `bun test` (39 pass) are green.
- **Build check** (local only; no deploy). A plain `vite build` fails only at the SSR step: it cannot resolve `cloudflare:workers` without Alchemy's Cloudflare plugin. I ran a scratch config that marks it external.
  - Client and server built, and the leak guard passed.
  - The prerender wrote `index.html`, `cv.html`, `gallery.html` and `404.html`.
  - Their heads match the baseline.
  - The preloads point at hashed assets (`/assets/sun-….webp`), which are the same URLs the `<img>` tags use.
  - Not tested: whether the guard fires on a leak (nothing leaked), and a real `alchemy deploy` build.
- **`bun run dev`** status codes:

  | Status | Paths |
  | --- | --- |
  | 200 | `/`, `/blog`, `/blog/a-tour-of-alchemy-through-better-t-stack`, `/projects`, `/cv`, `/gallery`, `/watching`, `/admin`, `/admin/posts/new`, `/admin/posts/1`, `/blog?utm_source=x`, `/favicon.svg`, `/og.png`, `/api/posts` |
  | 404 | `/blog/does-not-exist`, `/admin/posts/abc`, `/nope/deeper` |
  | 301 | `/blog/` → `/blog` |

  Every page's head tags (title, meta name/property, canonical, `lang`) equal the baseline in `$S/baseline/head/`. The only addition is the dev-only `effect-ui-devtools` meta.

- **Browser** (T3 preview), 1280×800 and 390×844:
  - Pages render and hydrate.
  - The toggle switches to dark, stores `dark`, and sets `aria-pressed`. A reload in dark has `.dark` before hydration.
  - Toggling back to the system theme clears the storage.
  - A client navigation `/blog` → `/projects` at desktop width stays in the same document and calls `document.startViewTransition` once.
  - At phone width, `/projects` → `/` → `/cv` makes no call.
  - Back from home to a post restores the post.
  - `/admin/posts/new` loads the lazy admin stub with its title and robots tag.
  - The dev-only "preloaded but not used" warnings come from Vite's dev URLs.
- **Dev backfill** from phase 2: `bun run posts rerender --url=http://127.0.0.1:3005` printed `rendered 6 posts`.
- The dev server was stopped.

### What the next phase must know

- **Public pages**: replace the stubs in `src/pages/` (`blog/blog-index-page.ts`, `blog/post-page.ts`, `projects-page.ts`, `watching-page.ts`, `cv-page.ts`). Keep each page's `head` (it already matches the baseline) and its `*NoDeps` / provided pair. `src/pages/placeholder.ts` goes when the last stub does.
  - The post page renders `PublishedPost.content` (see phase 2), and fills the leaf's `sections` slot from `content.toc`. `Leaf(h, { route, sections })` is called from the root's view, so the root has to pass it, for example from its `post` query result.
- **Admin**: replace `src/pages/admin/admin-page.ts` (keep `server: false`, the lazy load and `AdminPending` as the shell). Port the editor from `.reference/tanstack/src/admin` and `routes/admin*`, using `HttpApiClient.make(AdminApi)`. Build styled kit wrappers then.
- **Cleanup**:
  - Delete `.reference/`.
  - Drop `html` from the save and the column, and `src/posts/render.ts` and `@tanstack/markdown`.
  - Remove `cva` and `cn` from `sortTailwindcss.functions` if nothing uses them.
- **Before prod**: verify `notFoundHandling: "404-page"` on a non-prod deploy (see the deviations), and that the Alchemy build runs the prerender with the real Cloudflare plugin.

## Phase 4: Public pages (plan 4.3), 2026-12-01

Every public route is a full port: home, writing (blog index), post, projects, watching, CV, gallery and the 404 page. They were checked against `$S/baseline/` at desktop and phone width, in light and dark. Each page's head matches `baseline/head/` apart from asset hashes. Admin is still the phase 3 stub.

### What was built

- **`src/pages/blog/blog-index-page.ts`**: posts by year, with a dagger on the ones this reader has opened.
  - The `ReadOpenedPosts` Command runs `openedSlugs()` (`src/posts/opened.ts`) on the client. The server never renders a dagger.
- **`src/pages/blog/post-page.ts`**: the plate (header image and caption), the body, and the prev/next turn.
  - The turn reads `ListPosts`, so it is server-rendered. A client turn reuses the contents page's cache.
  - The `MarkPostOpened` Command calls `markOpened(slug)`.
  - A missing slug renders "No such page". The root still owns the 404 status, through `model.missingSlug`.
  - `postHead` adds `link rel=preload as=image` for the plate.
- **`src/components/post-body.ts`**: renders `PublishedPost.content` (phase 2's stored document).
  - Headings get ids from the stored TOC, each with a `#` self-link.
  - Outbound links get `target="_blank" rel="noopener noreferrer"`; links within the site don't.
  - Code is rendered from the stored Twinkleplop tokens (`twinkleplop language-*`, `tok <kind>` spans).
- **`src/components/table-of-contents.ts`**:
  - `groupSections` nests each h3 under the h2 before it. `visibleId` maps an h3 inside a folded section to its h2.
  - `ThumbIndex` is the leaf's index. Its model holds `open` and `current`; `restore` clears `current`.
    - Its nav mounts **`FollowReader`**: a `Mount.makeStream` that emits the id of the heading under the reader. It listens to window scroll and resize, starts with an initial read, and uses `Stream.changes`. It reaches the DOM through `nav.ownerDocument`, never a global `document`.
    - Its manicule span mounts **`GlideManicule`**. It measures the active link, sets `transform` and `opacity` on itself, and moves again when a `ResizeObserver` reports the list changed size (a section unfolds).
  - `FoldedSections` is the phone's `<details>` list. It folds the same way and keeps no place.
  - `src/app.ts` `OpenPostSections` fills the leaf's `sections` slot from the root's `post` query.
- **Other pages**:
  - `src/pages/projects-page.ts` and `src/pages/cv-page.ts` (with the entries from `src/cv/cv.ts`).
  - `src/pages/watching-page.ts`: the diary. Its head preloads the latest entry's poster (`latestPosterPreload`).
  - Gallery, home and the 404 page are from phase 3.
- `src/pages/placeholder.ts` is deleted.
- **`src/server/pages.ts`**: `PageRoutesFrom(document, publicServices)` builds the page routes over any `PublicService` layer. `PageRoutes(document)` is `PageRoutesFrom(document, PublicServiceLayer)`. The test harness (`test/support/server.ts`) now mounts the page routes over the same fakes as its API, with a minimal `testDocument`.
- **Tests** (65 pass, 11 files):
  - `test/support/content.ts`:
    - Fixture posts: `a-tour`, with a plate, h2s, h3s and code; and `a-note`, with no plate and no sections.
    - Projects and a diary.
    - `makeTestContent()`, which records each `PublicContent` call.
  - `test/head.test.ts` (9 tests): each URL's title, meta, canonical and preload tags against the baseline values, including the post with a plate, the post without one, a missing post and an unknown path.
  - `test/server/pages.test.ts` (5 tests), through the real handler:
    - A post renders with heading ids, self-links, Twinkleplop spans, an outbound `_blank` link and the thumb index.
    - A missing slug answers **404**.
    - An unknown path answers 404.
    - `/blog` has no dagger.
    - `/projects/` answers 301.
  - `test/ui/play.test.ts` (4 tests):
    - Navigation: `/` → `/blog` → post → "Turn back" → back. Each page fetches once, and going back reads the cache.
    - A missing post.
    - The thumb index: folded h3 → h2, unfold, `null` clears, refold. It drives `FollowReader` with `play.mounted`.
    - The phone list folds on its own.
  - `test/ui/ssr.test.ts` (8 tests): `ssr` for `/`, `/blog`, a post, `/projects`, `/watching`, `/cv`, `/gallery` and a missing post. Each test asserts:
    - The page component is adopted.
    - `misses` is `[]`.
    - The client makes no fetches.
    - Only the server read the content.
- **Dependencies**: `happy-dom@21.0.4` and `@happy-dom/global-registrator@21.0.4` (devDependencies, pinned exactly). There is still one copy of `effect`.

### Decisions and deviations

- **happy-dom is registered only in `test/ui/ssr.test.ts`** (`beforeAll` / `afterAll`). `ssr` needs a DOM to hydrate into, and Bun has none. The other tests stay DOM-free, as the Worker is. That also means a stray global `document` in a component fails them.
- **Mounts hold the DOM reads, not subscriptions in the component.** The first scroll spy read `document` from a subscription, and the Play tests failed with "document is not defined". Inside a Mount it runs only on a real host. TestHost records mounts and never runs them, so the tests use `play.mounted(locator, FollowReader, id)`.
- **TestHost does not handle link clicks** ("nothing handles click"). The Play tests' `follow` helper asserts the link's `href`, then calls `router.navigate`. Real-browser clicks were checked by hand.
- **Preloads have no `fetchpriority`.** `HtmlHead.link` has no such attribute. The baseline's `fetchpriority="high"` on the plate and poster preloads is dropped. The URLs and `as` match.
- **`<li>` content is wrapped in `<p>`**: Effect UI renders a list item's paragraph as a paragraph. The old renderer left tight items bare. It looks the same, and no CSS change was needed.
- **Hard breaks and autolinks** now render as `<br>` and links. The old renderer printed some of them as literal text.
- **The post page server-renders the prev/next turn.** It fetches `ListPosts` as well as the post. The old site filled the turn on the client.
- **Dev only**: a stale `node_modules/.vite/lock` once kept the dev server from optimizing dependencies. Deleting it fixed that. No code change.

### Verification

- `bun run typecheck`, `bun run check` and `bun test` (65 pass) are green.
- **Browser**:
  - Tools: the T3 preview tab (Chrome) for pixels and interaction; agent-browser for a console sweep across every page.
  - Widths and themes: 1280×800 and 390×844, light and dark.
  - Every page matched its baseline. Pixel difference was 0.8–3.7%, mostly the dev-only devtools badge.
  - Blog daggers appear after a post has been opened.
  - Post page:
    - The plate, heading self-links and the code block render, in both themes.
    - Outbound links open a new tab.
    - **Scroll spy and manicule**:
      - At the top of the post, no entry is current and the manicule is hidden.
      - Scrolling moves it from heading to heading.
      - In a folded h3, it points at the parent h2. Unfolding moves it to the h3. Refolding moves it back.
      - At the bottom of the page, it points at the last heading.
    - A client turn to the next post keeps tracking.
    - The phone's `<details>` list and its carets work.
  - Client navigation never reloads. Each page fetches its API once. Back navigation does not refetch.
  - Console: no errors on any page.
- **Hyphenation**: agent-browser's Chromium has no hyphenation dictionaries, so `hyphens: auto` does nothing there and lines wrap differently from the baseline. The preview tab hyphenates exactly as the baseline does ("inter-nal", "produc-tion"). It is not a site bug.
- **"ink.webp preloaded but not used"** is a dev-only warning, seen in the preview tab. The preload is in `index.html` since phase 3, and the baseline has it too.
- `bun test` prints warnings that predate this phase. Every test passes.
- The dev server was stopped.

### Known gaps

- There are no dark-theme baselines at phone width, so dark at phone width was checked by eye only.
- The leaf's thumb index can be taller than the sticky leaf on a long post. It then scrolls inside the leaf (`md:overflow-y-auto`), as it did in the old site.
- The old `src/posts/render.ts`, the `html` column and `@tanstack/markdown` are still present (cleanup phase).

### What the next phase must know

- **Admin** (unchanged from phase 3's notes): replace `src/pages/admin/admin-page.ts`, keeping `server: false`, the lazy load and `AdminPending`. The post preview can reuse `src/components/post-body.ts` on a draft's rendered content.
- **Any DOM work** (measuring, listeners, observers) belongs in a `Mount`, reaching the DOM through the element (`ownerDocument`). Then TestHost tests stay DOM-free and use `play.mounted`.
- **New pages**: add their head to `test/head.test.ts` and a row to the `test.each` in `test/ui/ssr.test.ts`. `test/support/content.ts` holds the fixtures.
- **Server page tests** go through `withHarness`. Its page routes run over the harness's fake projects and Letterboxd, and its real posts.
- **Cleanup** (as in phase 3): delete `.reference/`, the `html` column, `render.ts` and `@tanstack/markdown`.
- **Before prod** (as in phase 3): verify `notFoundHandling: "404-page"` on a non-prod deploy.

## Phase 5: Admin (plan 4.4), 2026-12-01

The admin is a full port: `/admin`, `/admin/posts/new` and `/admin/posts/:id`. It was checked against `$S/baseline/admin-*` at desktop and phone width, and every flow was run on the dev stage, in light and dark. Access is bypassed in dev.

### What was built

- **Loading and layers**:
  - `src/app.ts` loads `AdminPage` with `Component.lazy`, as in phase 3. The server renders the `AdminPending` fallback.
  - `src/pages/admin/admin-page.ts` is `Component.provide(ListAdminPosts.layer + AdminContent.layerHttp, { server: false })`. AdminContent is provided once there, for every query and Command below it.
  - The HttpClient comes from the entries. `src/entry.client.ts` merges `FetchHttpClient.layer`. `src/server/pages.ts` exports `NoHttpClient` (every request dies), which is never called because the admin is `server: false`. The SSR, head and play tests provide it too.
- **`src/pages/admin/admin-page.ts`**:
  - The post list: "Draft" or the date, and `aria-current` on the open post.
  - The home tally, "N published, M drafts".
  - The route's page.
  - The signed-out / unavailable state with "Try again" (`RetryAdmin` invalidates `ListAdminPosts`).
  - Heads: "Admin", "New post", and the post's title.
- **`src/pages/admin/posts/edit-post-page.ts`**: `GetAdminPost` with a skeleton. A missing id shows "This post doesn’t exist". On success it renders the editor keyed by the post id, so switching posts starts a fresh editor.
- **`src/admin/post-editor.ts`**: the editor component, with these parts:
  - **Fields**: the title textarea (Enter is swallowed), the slug (which follows the title until edited), the summary, the header image, the caption and the Markdown body.
  - **Toolbar**:
    - The status line (`role="status"`).
    - The Preview toggle (`src/components/toggle.ts`).
    - The ⋯ menu: View on the blog, Publish/Unpublish, Delete post… It uses `src/components/action-menu.ts`.
    - Save, plus Publish for drafts.
  - **Commands**:

    | Command | Behaviour |
    | --- | --- |
    | `SavePost` | `mode: "queue"`. Invalidates `ListAdminPosts` and `GetAdminPost`, and writes the saved post into `GetAdminPost` for its id. |
    | `PublishPost` / `UnpublishPost` | Optimistic `patchStatus` (exported and tested) on the list and the post, then invalidate. |
    | `DeletePost` | Optimistically filters the list, then returns to `/admin`. |

    Publishing a dirty draft saves first.

  - **New posts**: saving one replaces the URL with `/admin/posts/:id`, and the guard is lifted while it does.
  - **Conflicts**: a stale save (412) shows the "changed elsewhere" banner as before. A taken slug focuses the slug field.
  - **Ctrl+S / Cmd+S**: `HtmlSubscription.shortcuts` with `whileTyping`.
  - **Unsaved-changes guard**: `Router.blocked` while the draft differs from the last save. It opens "Discard unsaved changes?" (`src/components/confirm-dialog.ts`), and Discard calls `Router.Retry`. `BrowserRouter`'s default `warnOnUnload` adds the `beforeunload` prompt.
  - **Preview**:
    - It is open by default only at `(min-width: 80rem)`, via `onMediaQuery`. That is the old `useState(matchMedia(...))`.
    - Typing updates `draft.body` at once. The preview's body follows 150 ms after the last keystroke, through a `Subscription` keyed on the body.
    - `src/admin/post-preview.ts` parses with `renderPostContent` behind a one-entry memo. The editor draws it through `h.lazy`, so keystrokes in other fields don't re-render it.
- **`src/admin/header-image-field.ts`**:
  - The chooser has a kit `FileDrop` (accept list, size limit as a `ByteSize`), alt text and "Upload and use". Library reuse uses `ListMedia`, which is fetched only while the chooser is open.
  - Rejections (none chosen, wrong type, too large, more than one) show an inline alert.
  - The picked `File` is held in the `PickedImage` service (`src/admin/picked-image.ts`, an object URL revoked on replace and on scope close), never in the Model.
- **Kit wrappers** in `src/components/`:
  - `confirm-dialog.ts` (AlertDialog), `action-menu.ts` (Menu), `toggle.ts` (Toggle).
  - `kit-events.ts`: `sendNothing` for kit events the caller ignores.
  - All are styled with the shadcn classes the TanStack admin used. The icons are inline SVG.
- `src/admin/failure.ts`: `describeFailure` / `describeFailureSentence` over the admin's typed failures.
- **`tsconfig.json`**: `@effect/ui-kit` is added to `allowedExperimentalApis`. Phase 5 is the first kit user; without it the experimental-API warnings fail `tsc`.
- **Tests** (`test/ui/admin.test.ts`, 12): they run the real admin through `HtmlPlay` against the phase 2 server harness (real handlers, a sqlite D1 and an in-memory R2), via `harness.browserClientLayer` in `test/support/server.ts`.

  | Test | Covers |
  | --- | --- |
  | Create a draft | Ctrl+S moves to its URL. |
  | Edit and save | The Save button. |
  | Conflict | A stale save after `updated_at` was bumped in sqlite shows the 412 banner. |
  | Validation | A taken slug, and the title rule. |
  | Status | Publish, then unpublish from the menu; `publishedAt` is kept. |
  | Delete | The dialog's Keep, then Delete, back to `/admin`. |
  | Guard | Keep editing, then discard. |
  | Preview | The debounce, with `TestClock`, and a Markdown error. |
  | Upload rejections | No file, a non-image, too large. |
  | Upload | Success with alt text. |
  | Optimistic patches (2) | `Query.applyPatches` of `patchStatus`. |

### Decisions and deviations

- Commands use `Command.match` on domain success types, which `writes` needs. `SavePost` invalidates `GetAdminPost` as a whole, because the cache reports `UncoveredWrite` when a write's target is neither invalidated nor patched.
- **Optimistic publish** sets a missing `publishedAt` to now. The server's value replaces it on refetch.
- **Deviations from the TanStack admin**:
  - FileDrop's "Choose a file / or drop one here" replaces the bare `<input type=file>`.
  - Validation is hand-written, not the kit's Validation/Field, to keep the old wording and timing.
  - The status line is `role="status"`, not `aria-live` (still polite).
  - A preview parse error shows an inline alert ("The preview stops at line N: …"). The old preview had no failure case: it rendered HTML with `@tanstack/markdown` and never parsed the stored document, so it could not show the error a save would hit.
  - "Choose one image." is new, for the kit's too-many-files rejection.
- No dependencies were added.

### Verification

- `bun run typecheck`, `bun run check` and `bun test` (77 pass, 12 files) are green.
- **Bundle split**: a local `vite build` with a scratch config (no deploy; it wrote the gitignored `dist/`).
  - `admin-page-*.js` (364 kB) holds the editor, the Markdown parser (`ParseError`), Twinkleplop, "Discard unsaved changes" and `SavePost`.
  - The reader's `index-*.js` contains none of them. It has only the CSS class string `twinkleplop` that `post-body.ts` writes.
- **Browser** (T3 preview, own tab, closed after; `bun run dev`), 1280×800 and 390×844, light and dark:
  - `/admin` and `/admin/posts/1` match `admin-desktop-light`, `admin-phone-light`, `admin-post-1-editor-desktop-light` and, with Preview pressed, `admin-post-1-editor-phone-light`.
  - The ⋯ menu's position and styling, and Escape returning focus to the trigger.
  - The guard: editing the caption updated the preview and the status line. Clicking another post opened the dialog, and Discard moved to it with nothing saved.
  - The chooser:
    - The library grid, with the current image marked.
    - "Upload and use" with no file shows "Choose an image file first."
    - A dropped `.txt`, through a synthetic `DragEvent`, shows the wrong-type message.
  - A full lifecycle on a throwaway post, in dark at phone width: new → Ctrl+S (URL became `/admin/posts/20`) → Publish → Unpublish from the menu → Delete (the stacked phone dialog, focus on "Keep post") → `/admin`. The dev data is back to its 6 posts.
- **Dev-only console noise**:
  - Vite's first-load "504 Outdated Optimize Dep".
  - The sun/moon "preloaded but not used" warnings (see phase 4).
  - The devtools MessageLog's "FileDrop.message failed to encode": a `File` is not JSON, so the inspector logs a placeholder.
- The dev server was stopped.

### Known gaps

- `beforeunload` comes from `BrowserRouter` (`warnOnUnload` defaults to true). It is not tested: TestHost has no unload, and a browser reload was not tried.
- A real drag of a file onto the drop zone was not done. The preview tool's upload needs an `<input type=file>`, which FileDrop creates only on click, so the drop was synthetic.
- No head test covers the admin titles. They were checked in the browser.
- **Not run on the dev stage**:
  - A successful upload. It is covered by the test against the in-memory R2.
  - The 412 conflict. It is covered by the test.

### What the next phase must know

- **Cleanup**:
  - Delete `.reference/`. The admin was the last thing ported from it.
  - Remove the `html` column, `src/posts/render.ts` and `@tanstack/markdown`. The admin save path no longer needs `html` on the client; check the server's save before dropping it.
- **New admin flows**:
  - Add a play test to `test/ui/admin.test.ts`. `runAdmin` gives a real server over sqlite. `openPost` makes a draft and returns its URL.
  - Kit components need a handler for every event (`sendNothing` for the ignored ones).
  - AlertDialog's portal renders nothing while closed, so wrap it in an element (`div.contents`).
- **Before prod** (as in phases 3–4): verify `notFoundHandling: "404-page"` on a non-prod deploy. Confirm that Access still gates `/admin*` and `/api/admin*` on the deployed Worker.

## Phase 6: Cleanup and full verification (plan phase 7, minus prod), 2026-12-01

### What changed

- **Deleted**: `.reference/` (the TanStack app kept for porting; the admin was its last user) and `.tanstack/` (TanStack's gitignored tmp dir). The gitignored `dist/` from an older build (dated 2026-11-07) was replaced by this phase's local build output.
- **Dependencies**: nothing left to remove from `package.json`. Phase 3 had already dropped React, react-dom, `@types/react*`, every `@tanstack/react-*`, `@tanstack/devtools-vite`, `@tanstack/router-cli`, `@vitejs/plugin-react`, oRPC, shadcn, `@shadcn/lint`, `components.json`, `@base-ui/react`, `class-variance-authority` and `@phosphor-icons/react`; phase 2 dropped `jose`. A clean install confirms none are in `node_modules` (only `preact`, from `posthog-js`). `tw-animate-css` stays: `confirm-dialog.ts` and `action-menu.ts` use its `animate-in`/`fade-*`/`zoom-*`/`slide-in-*` classes.
- **`@tanstack/markdown`, `@twinkleplop/markdown-core` and `src/posts/render.ts` stay, deliberately.** The task keeps the `html` column until prod is backfilled. Nothing reads `html` any more, but a save still writes it so that a rollback to the old site (which reads only `html`) shows posts saved after the cutover. Writing `""` would keep the column but make it useless as a net. They go together with the column (checklist below). `render.ts` and the `html` comments in `src/db/schema.ts`, `src/posts/admin-posts.ts` and `test/posts/content.test.ts` now say this. `test/posts/content.test.ts` also uses `renderPost` to prove heading ids match the old ids; drop that assertion with the renderer.
- **Lint and format config**: removed the `.reference/**` ignores from `oxlint.config.ts`, `oxfmt.config.ts` and the `tsconfig.json` `exclude` (with its comment), and `cva`/`cn` from `sortTailwindcss.functions`. The react, tanstack and shadcn presets, the shadcn jsPlugin and ignores, the TanStack `only-throw-error` allowance and `react/function-component-definition` were already gone (phase 3). Compared with HEAD, `no-use-before-define` (`functions: false`) is new, for `src/posts/content.ts`'s mutually recursive walkers; it is not the old route-file tweak.
- **`func-style: ["error", "declaration"]` re-checked and kept.** A probe file with `export const Card = <M>(h: Html.H<M>, …) => h.div…` (the shape in Effect UI's guide) fails it ("Expected a function declaration"). Every view helper in `src/` is already a `function` declaration, and inline arrows (callbacks, `update` arms, `h => …` children) are not affected. A comment on the rule says so, and `AGENTS.md` tells agents.
- **CI**: `.github/workflows/ci.yml` renamed to `.github/workflows/check.yml` (workflow name `Check`, concurrency group `check-…`). Same single job: `bun install --frozen-lockfile`, `bun run check`, `bun run typecheck`, `bun test`. No deploy. Not run on GitHub.
- **`.mcp.json`** (new): the Effect UI DevTools MCP server, `effect-ui` at `http://127.0.0.1:4774/mcp`. Checked: under `bun run dev` the server answers an MCP `initialize` with 200. Claude Code asks before using a project MCP server, so it is inert until the owner approves it. `dispatch` stays off (read-only tools).
- **Docs**:
  - `README.md`: the stack (Effect UI, HttpApi, `Website.EffectUI`, `effect/jose`, Markdown parsed and highlighted on save, inline SVG icons, `bun test`), a Develop section (install, `bun run dev`, check, typecheck, test, DevTools and its MCP server, CI), the post Markdown limits, and `bun run posts rerender`.
  - `PRODUCT.md`: posts are "parsed into a document and highlighted … when saved"; the site is "an Effect UI app"; the admin editor renders only in the browser behind a server shell; the Markdown limits; the principle now reads "**The reader gets a finished page.** Posts are parsed and highlighted when saved, so the server sends readers a finished page."
  - `AGENTS.md`: a new project section on top (what to read first: `node_modules/@effect/ui/AGENTS.md`, `node_modules/effect/AGENTS.md`, issue 0001; where things live; rules that bite). The Ultracite section below it is unchanged.
  - `DESIGN.md`: four statements that named deleted files or mechanisms (`link-out.tsx`, `render.ts`'s `links-out` extension, TanStack Router's `defaultViewTransition` and `src/router.tsx`, shadcn primitives in `src/components/ui/`) now name `link-out.ts`, `post-body.ts`, `app.ts`'s `ChangedRoute` and the kit wrappers. Nothing else in it changed; the "shadcn mapping" token names (`--primary` and so on) still exist in `src/styles.css`.
  - `.agents/skills/blog-posts/SKILL.md`: unchanged; its commands are unchanged (`rerender` is new but is not an editing command).
  - `docs/issues/0001-effect-ui-preview-pins.md`: the stale "old TanStack site still deploys" line replaced with this phase's build and install checks; the exit plan now also swaps the `allowedExperimentalApis` entries and updates `AGENTS.md`/`README.md`.
  - `docs/research/effect-ui-rewrite.md` §8: a Status column per plan phase.

### Verification

- **Clean install**: `rm -rf node_modules`, then `bun install --frozen-lockfile` with `BUN_INSTALL_CACHE_DIR` set to an empty scratch directory, so every tarball came from the network (3.8 s). Exit 0, `prepare` patched tsc, oxlint, oxlint-dts and tsgolint, `bun.lock` byte-identical to before. `bun pm ls --all` shows one `effect@4.1.7`. One postinstall is blocked (`core-js`, untrusted, unchanged from before). An earlier plain `bun install` from the global cache also succeeded.
- `bun run check` exit 0 (oxfmt: 130 files formatted; `bun x oxlint` run on its own: exit 0, no output). `bun run typecheck` exit 0 (it still prints the three `schemaClassMissingBrand` suggestions). `bun test`: 77 pass, 0 fail, 12 files.
- **Production build with Alchemy's real plugins** (local only, no deploy, no credentials): a scratch config, `$S/vite.alchemy-build.config.mts`, merges `vite.config.ts` with `makeEffectUICloudflareTarget({ assets: { notFoundHandling: "404-page" } }).vitePlugins({ root })` from the pinned `@alchemy.run/frontend-frameworks`. That is the plugin chain `Website.EffectUI` builds with: the `virtual:alchemy/effect-ui-worker` wrapper and `@alchemy.run/cloudflare-runtime/vite`. `vite build --config …` exit 0. It wrote `dist/client/{index,cv,gallery,404}.html` (the prerender ran in the build, with no `cloudflare:workers` external needed) and `dist/server/index.js`, which ends `export default { fetch: (request) => handler(request) }` and re-exports `prerender`. The leak guard passed. The prerendered heads of `/`, `/cv` and `/gallery` match the baseline exactly (`$S/headcmp.py`). Server bundle: `index.js` 745 kB (190 kB gzip), `assets/admin-api-*.js` 2.2 MB (554 kB gzip; Twinkleplop grammars, Drizzle and the API), admin chunk 289 kB. That is about 0.82 MB gzip in all, under Workers' 3 MB (free) / 10 MB (paid) compressed limits. This does not prove an `alchemy deploy` build: the deploy runs the build in a child process with the resource's own options.
- **Reader JS** (compressed with `gzip -9` and `brotli -q 11`; the static import closure of what each page loads):

  | Build | Page | Files | Raw | gzip | brotli |
  | --- | --- | --- | --- | --- | --- |
  | HEAD `b1be8a8` (TanStack, built from `git archive` in `$S/head-src`) | `/` | 19 | 479 kB | 160 kB | 141 kB |
  | HEAD | a post | 24 | 483 kB | 163 kB | 142 kB |
  | Effect UI (this branch) | `/` and any post (one chunk, `index-*.js`) | 1 | 521 kB | 179 kB | 154 kB |

  Both exclude the lazy PostHog chunk (`posthog-js` plus `web-vitals`, about 132 kB gzip on this branch), which loads after hydration only when `VITE_POSTHOG_KEY` is set. HEAD's scratch build had no `.env.local`, so its PostHog import was dropped; the branch build read the repo's `.env.local`. CSS is 16.1 kB gzip on HEAD and 13.4 kB on the branch. So reader JS is about **+11% gzip on `/` and +10% on a post**, in line with plan §7.5 ("no meaningful bundle win"). The admin chunk (120 kB gzip) loads only on `/admin*`. HEAD's TanStack build failed at its SSR step (`cloudflare:workers`), after the client build, which is all this table uses.

- **Post HTML** (dev server, the Alchemy post): baseline 160 kB raw / 28.5 kB gzip; now 124 kB / 24.8 kB, of which the `#state` script is 48.6 kB raw. Plan §7.6 expected parity, and it is smaller.
- **`bun run dev` statuses** (dev stage, local D1): 200 for `/`, `/blog`, the Alchemy post, `/projects`, `/cv`, `/gallery`, `/watching`, `/admin`, `/admin/posts/new`, `/admin/posts/1`, `/blog?utm_source=x`, `/api/posts`, `/favicon.svg` and `/api/admin/posts` (dev bypass). 404 for `/blog/does-not-exist`, `/admin/posts/abc`, `/nope/deeper`, `/media/does-not-exist` and `POST /ingest/nope`. 301 for `/blog/` → `/blog`. `bun run posts list --url=http://127.0.0.1:3005` lists the 6 dev posts.
- **Heads** (dev, `$S/p6-head/` vs `$S/baseline/head/`): every page equals the baseline apart from the dev-only `effect-ui-devtools` meta, except **`/admin/posts/1`, whose server title is now `Edit post | Oscar Gabriel`** (baseline `Admin | Oscar Gabriel`). That is phase 5's admin head: the server waits for the lazy admin module and emits its fallback title, the same fallback the old route used once it loaded. The page is noindex and behind Access, so it is recorded, not changed.
- **Browser**:
  - **agent-browser**: the full matrix, 11 views × desktop 1280×800 / phone 390×844 × light / dark, 44 shots in `$S/p6-shots/`, from `$S/p6-shots.sh`. The views: home, blog, post top, post at its first code block, projects, CV, gallery, watching, missing post, admin, and admin post 1.
    - **Diffs**: against the 25 baselines (downscaled from DPR 2, ImageMagick AE with 10% fuzz; pairs in `$S/p6-cmp/pair-*.png`), 0.3–2.3% for most. The outliers: CV phone 3.4% and post phone code 5.4%, from agent-browser's missing hyphenation dictionaries and a different scroll offset. Admin editor phone was 13.3%, because the baseline was taken with Preview pressed.
    - **Dark**: the shots with no baseline (everything in dark except home and the post on desktop) were looked at as contact sheets (`$S/p6-cmp/sheet-*.png`). Nothing is broken: paper and ink are inverted, plates, Twinkleplop and the admin all render. The desktop dark post matches its baseline.
  - **T3 preview tab** (Chrome, own tab, closed after):
    - The phone CV against its baseline: 0.35%, so the 3.4% above is agent-browser's.
    - At 1280×800, client navigation home → `/blog` → post → back stays in one document, with titles updated and 3 view transitions for 3 path changes.
    - The theme toggle stores `dark`, then clears storage on return to the system theme. A live `prefers-color-scheme` change flips `/cv`.
    - Scrolling the post to "Out of the Box" moves the manicule there, and the code is highlighted (screenshot checked).
    - `/admin/posts/1` at 390×844, dark, with Preview pressed: it renders, the preview has highlighted code, and the status reads "Published · All changes saved". After a reload in light it matches the baseline editor.
    - Console: only Vite's dev-only "504 Outdated Optimize Dep" on first load.
  - **Admin and the system theme**: the admin does not follow a _live_ system theme change until reload. It has no leaf, so it has no `ThemeToggle`. The old site was the same: its `matchMedia` listener lived in the leaf's toggle (`theme.tsx` `subscribe`, used only by `ThemeToggle`).
- The dev server, the preview tab and agent-browser are closed; ports 3005 and 4774 are free.

### Open issues for the owner

- **Projects copy is now false.** `src/projects/data.ts` describes this site as "built with TanStack Start, Effect, oRPC, Drizzle, and Alchemy". It is site copy in the owner's voice, so it was not changed. Suggested: "built with Effect, Effect UI, Drizzle, and Alchemy on Cloudflare Workers, D1, R2, and KV." `test/head.test.ts` does not assert it.
- **`.claude/CLAUDE.md` is a separate copy of the old `AGENTS.md`** (not a symlink), so it lacks the new project section. It is agent configuration, so it was left for the owner: replace it with a line `@AGENTS.md`, or a symlink.
- **`PRODUCT.md` "Current look"** still says the site uses "placeholder shadcn neutrals and JetBrains Mono". That was already stale before this branch (DESIGN.md's book look replaced it). It sits in the owner's Brand Commitments and was left alone.
- `index.html` comments (which ship in every page) still say the preloads match what "React did for the TanStack site". They are harmless, but can be reworded.

## State at end of migration (2026-12-01)

- Branch `effect-ui-rewrite`, HEAD still `b1be8a8`, **nothing committed, staged, pushed or deployed**. Every change is in the working tree. `.plates/` (untracked, dated 2026-10-09) predates the migration and was not touched.
- The whole site runs on Effect 4.1.7 + Effect UI (`@effect/ui`, `@effect/ui-kit` and `@effect/ui-devtools` at `9a74c82`), deployed through Alchemy `main` preview tarballs with `Cloudflare.Website.EffectUI` (`docs/issues/0001-effect-ui-preview-pins.md`).
- `/`, `/cv`, `/gallery` and `/404` are prerendered. `/blog`, posts, `/projects` and `/watching` render per request on the Worker. `/admin*` is a server shell plus a lazy client-only body. `/api/*` and `/api/admin/*` are Effect `HttpApi`; `/media/*` and `/ingest/*` are `HttpRouter` routes. Access is verified with `effect/jose`.
- Posts store `doc` (encoded Markdown document), `code` (Twinkleplop spans) and `toc`, written on save. `html` is still written (rollback net). Dev D1 is backfilled; prod is neither migrated nor backfilled.
- Checks: format, lint (Effect rules, deny warnings), typecheck and 77 bun tests all pass. CI `check.yml` runs those four on push and PR, and has never run on GitHub.
- No dependency of the old stack remains except `@tanstack/markdown` and `@twinkleplop/markdown-core` (for `html`).

## Production cutover checklist

Run by someone allowed to touch prod (agents in this migration were not). `$S` scripts are in the session scratchpad and may be gone; each step says what they do.

1. **Parse prod posts first. This is a hard gate: don't deploy until every prod body parses.** A post whose `doc` is NULL is parsed on each read with `Effect.orDie` and has no fallback to the stored `html` (`src/posts/posts.ts`), so a body the parser rejects becomes a 500 for readers. With `CF_ACCESS_CLIENT_ID`/`CF_ACCESS_CLIENT_SECRET` set, `bun run posts pull <slug> --out=<dir>/<slug>.md` for each prod post, then run `MarkdownParser.parseMarkdown` (from `effect/ui/html`, the installed `effect@4.2.0`) over each body without frontmatter (`$S/parse-check/parse-posts.ts <dir> <report.json>` did this against the old `@effect/ui/html`; change its import). Any rejection (raw HTML, footnotes, reference links; task lists parse since 4.2) needs the owner's decision: wording must not change, so the options are an island, or an accepted rewrite by the owner.
2. **Capture prod before.** For `/`, `/blog`, every post, `/projects`, `/cv`, `/gallery`, `/watching`, `/blog/does-not-exist`, `/blog/` and `/blog?utm_source=x`: `curl -sS -H 'Sec-Fetch-Mode: navigate' -D <name>.headers.txt -o <name>.full.html https://oscargabriel.dev<path>`. The header makes curl look like a browser navigation to Cloudflare's asset layer; without it, curl takes a different path than browsers do. Run Lighthouse (mobile and desktop) on `/`, `/blog` and one long post, and save the reports.
3. **Required: a non-prod stage deploy first** (`varlock run --inject vars -- alchemy deploy --stage <name>`). `alchemy dev` doesn't run Cloudflare's asset layer the way production does, so this is the only place the built Worker meets it before prod. On it, check **in a real browser** (or with `-H 'Sec-Fetch-Mode: navigate'`):
   - **(a) Server-rendered URLs reach the Worker.** `/blog`, a post, `/projects`, `/watching` and `/admin` must render, not get the 404 page. The review found that `notFoundHandling: "404-page"` broke exactly this, and it was removed from `alchemy.run.ts` after the review; this step confirms the fix on Cloudflare.
   - **(b) Access still gates** `/admin`, `/admin/*` and `/api/admin/*`.
   - **(c)** `/`, `/cv` and `/gallery` come from the prerendered files.
   - **(d)** `/media/*` serves images and `/ingest/*` reaches PostHog.
4. **Deploy prod**: `bun run deploy`. The Drizzle resource applies `20261202044526_slippery_butterfly` (adds nullable `doc` and `code`). Until the backfill, readers get posts rendered on the fly from `body` (`src/posts/posts.ts` logs a warning per request), so the site works in between.
5. **Backfill prod**: `bun run posts rerender` (agent token). It must print `rendered N posts` with nothing under "failed"; a failure is step 1's owner decision.
6. **Compare**: fetch the same URLs again (with `-H 'Sec-Fetch-Mode: navigate'`, and open a few in a browser) and diff each head with `$S/headcmp.py <before>.full.html <after>.full.html` (title, meta name/property, canonical, `lang`). Expected differences: the plate and poster preloads lose `fetchpriority="high"`, and hashed asset URLs. Statuses must match (404 for the missing post, 301 for `/blog/`, 200 with `utm_*`). Run Lighthouse again and compare with step 2.
7. **Smoke-test the admin on prod**: sign in through Access, open a post, edit and save it (then undo the edit), publish/unpublish a throwaway draft, and run `bun run posts list` with the token. Upload is optional.
8. **Rollback, if needed**: the old site is HEAD `b1be8a8`, but **it cannot be deployed as is** once step 4 ran. Prod's migration history then has `20261202044526_slippery_butterfly`, which `b1be8a8` lacks, and Alchemy refuses a history missing an applied migration (see the `Arms` comment in `src/db/schema.ts`). Roll back from a branch of `b1be8a8` with that migration directory and the two nullable columns added to `src/db/schema.ts`. Posts saved after the cutover still carry `html`, so the old pages show them.
9. **After the cutover has held** (owner's call on how long): drop the rollback net in one change.
   - A migration dropping `posts.html`, and the field removed from `src/db/schema.ts`.
   - `html` removed from `renderedColumns` in `src/posts/admin-posts.ts`.
   - `src/posts/render.ts` deleted, with the `renderPost` assertion in `test/posts/content.test.ts`.
   - `@tanstack/markdown` and `@twinkleplop/markdown-core` removed from `package.json`.
   - Optionally, the on-the-fly render for a NULL `doc` in `src/posts/posts.ts` (prod is backfilled by then). The columns could then become NOT NULL.
10. **Later**: follow what is left of issue 0001's exit plan when Alchemy matches `virtual:effect/ui/server` (drop the patch and the preview tarballs). Watch the first CI run on GitHub: the frozen install needs `pkg.alchemy.run` to be reachable and the patch in `patches/` to apply.

## After the review (2026-12-01)

An independent review (Fable 5.2, high effort) returned **needs-fixes**. Fixed after it:

- **Blocker, fixed:** `alchemy.run.ts` no longer sets `notFoundHandling: "404-page"`. With a Worker and the default compatibility date, Cloudflare's asset layer answered every browser navigation to a server-rendered page with `404.html`. Re-running the asset worker's `canFetch` with the new config: `/` and `/cv` come from assets, and `/blog`, posts, `/projects`, `/watching`, `/admin` and `/api/*` reach the Worker. The cutover checklist now requires a staging deploy checked in a browser or with `Sec-Fetch-Mode: navigate`.
- **Dev hang on a warm Vite cache, fixed:** `vite.config.ts` sets `optimizeDeps.force` for `serve`. Before, `/node_modules/.vite/deps/*` requests hung on every warm start. After, three warm starts in a row served the deps at once.
- **Outline buttons had no border in light mode, fixed:** `src/components/button.ts` moves `border-transparent` from the base classes into the variants that want it. "Change image" is checked in the browser against the baseline.
- **Smaller fixes:** page responses send `text/html; charset=utf-8`; `scripts/posts.ts` prints any other tagged API error as one `Tag: message` line with exit code 1; `index.html` no longer mentions React.

Left for the owner:

- A post with a NULL `doc` is parsed per read with `Effect.orDie` and has no fallback to `html`. Checklist step 1 (parse prod posts) is now a hard gate rather than adding a fallback.
- `src/projects/data.ts` still says this site is built with TanStack Start and oRPC (owner's copy).
- Nits not changed: `MarkPostOpened` runs for a missing slug; the post plate and poster preloads lost `fetchpriority="high"` (`HtmlHead.link` can't set it); admin pages carry the reader images' preloads; `/admin/posts/:id`'s server title is "Edit post"; chunked admin JSON bodies over 5 MiB answer 500 rather than 413; the no-op `PressedEnterInTitle` message in the editor.

## Effect 4.2 (2026-12-02)

Effect 4.2.0 shipped Effect UI inside the `effect` package (https://effect.website/blog/effect-ui). This pass moved the branch onto it and updated every other dependency. Issue 0001 has the full record.

### What changed

- **Dependencies:**
  - `effect`, `@effect/sql-d1`, `@effect/platform-bun`, `@effect/platform-node` and `@effect/ui-devtools` went to exactly `4.2.0`. `@effect/ui` and `@effect/ui-kit` were removed.
  - `posthog-js` went to `1.456.7` and `vite` to `8.4.1`.
  - `oxlint` and `@oxlint/plugins` stay on `1.95.0`: `@effect/tsgo` is still `0.74.1`, and its `prepare` patch targets 1.95.
  - `overrides` now covers `effect` and the three `@effect/*` runtime packages, because the Alchemy tarballs pull in their own `4.1.7` copies of `@effect/sql-d1` and `@effect/platform-node`.
- **Imports:** `@effect/ui*` → `effect/ui`, `effect/ui/html`, `effect/ui/kit` and `effect/ui/testing`, and `virtual:@effect/ui/document` → `virtual:effect/ui/document`. The formatter re-sorted the imports; no other source edits were needed for `tsc`.
- **Alchemy patch:** `patches/alchemy-frontend-frameworks-effect-ui.patch` (Bun `patchedDependencies`) makes the `Website.EffectUI` Worker wiring match `virtual:effect/ui/server`. Without it, the deploy build would skip the Worker wrapper.
- **Lint config:** the `effecttsgo/experimental-api-usage` override is gone from `oxlint.config.ts`. `tsconfig.json` allows `effect/ui` as unstable and experimental API, and `@effect/ui-devtools` as experimental.
- **Stored post documents:**
  - 4.2 added `checked` to every Markdown `ListItem`, for GFM task lists. Documents stored by the old line fail to decode, which would have been a 500 for any post with a list.
  - `storedContent` in `src/posts/posts.ts` now renders from the body when the stored document doesn't decode, with a warning naming `bun run posts rerender`. There is a new test in `test/posts/content.test.ts`.
  - The dev stage's six posts were re-rendered (`rendered 6 posts`). Prod has no stored documents yet, so the cutover backfill writes the 4.2 shape.
- **Test:** `test/api/admin.test.ts` used `- [ ] task` as its rejected body; task lists parse now, so it uses raw HTML.
- **Docs:** `AGENTS.md` points at `node_modules/effect/ai-docs/src/90_ui/`, the guide that ships with 4.2. `README.md`, the CI comment, issue 0001 and the research note are updated.

### Verification

- `bun run check` 0, `bun run typecheck` 0, `bun test` 78 pass / 0 fail (77 before, plus the stale-document test).
- One copy each of `effect` and the `@effect/*` packages: no nested copies under `node_modules`.
- **Production build with Alchemy's real plugins** (local, nothing deployed): exit 0.
  - It prerendered `index`, `cv`, `gallery` and `404`.
  - `dist/server/index.js` ends with the patched Worker wrapper's default export.
  - Reader entry chunk: 520.8 kB (180.5 kB gzip), against 179 kB gzip before. PostHog is a separate lazy chunk, as before.
  - Admin chunk: 366.8 kB (123 kB gzip).
  - Server: `index.js` 751 kB (192 kB gzip), `admin-api` 2.23 MB (557 kB gzip).
- **`alchemy dev`:**
  - Every route answered (`/`, `/blog`, `/cv`, `/projects`, `/watching`, `/gallery`, `/admin` 200; `/nope` 404), and all six dev posts 200.
  - The first three requests after start were 500 while Vite re-optimised dependencies for the new lockfile.
  - Before the re-render, the four posts with lists logged the stale-document warning; after it, none did.
- **Browser:**
  - A post renders as before.
  - Client navigation from a post to `/blog` stays in the same document.
  - The admin editor loads with its preview, and "Change image" keeps its `oklch(0.895 0.008 80)` border.

### Still open

- Everything in "Left for the owner" above.
- Prod posts have still never been parsed (checklist step 1, now with 4.2's parser).
- Issue 0001's Alchemy half.

## Cutover (2026-12-02)

Deployed to production from `effect-ui-rewrite` at `560851c`, on the owner's instruction, following the checklist above.

1. **Prod posts parsed:**
   - There is no admin API in the new shape on prod yet, so the old CLI pulled all 8 prod posts (6 published, 2 drafts) from a throwaway worktree of `b1be8a8` (`bun run posts pull --all`).
   - Each body went through `renderPostContent` on `effect@4.2.0`: all 8 parsed and highlighted, with no rejections.
2. **Prod captured before:** the 15 URLs in step 2, with `Sec-Fetch-Mode: navigate`. Lighthouse was not run.
3. **Staging deployed** (`alchemy deploy --stage staging`, `https://oscargabriel-dev-website-staging-3xmjyjgakklli4cm.oscargabriel.workers.dev`), checked with navigation curls and in a browser:
   - **(a)** `/blog`, `/projects`, `/watching` and `/admin` reach the Worker; `/blog/does-not-exist` and `/nope` are 404 from the Worker; `/blog/` is a 301.
   - **(b)** Staging has no Access by design; `/api/admin/*` fails closed with 401.
   - **(c)** `/` and `/cv` come from the prerendered files (asset-layer headers, no charset), and the rest from the Worker.
   - **(d)** `/ingest/static/array.js` is 200. Staging has no media to check.
   - Every title matches prod. Client navigation stays in one document, and the console is clean.
4. **Prod deployed** (`alchemy deploy --stage prod`). A dry run first showed 2 updates (Database, Website) and no replacements or deletions. The Database update applied `20261202044526_slippery_butterfly`.
5. **Backfilled:** `bun run posts rerender` printed `rendered 8 posts`, with no failures.
6. **Compared:**
   - Every captured URL keeps its status except `/blog/`, which was a 307 and is now a 301.
   - The heads (title, meta, canonical, `lang`) of `/`, `/blog`, `/cv`, `/projects`, two posts and the missing post are identical (`headcmp.py`).
   - The new build serves `/assets/index-C401qKd4.js`, replacing `index-PXsYACdk.js`. `/media/*` serves images and `/ingest/*` reaches PostHog.
   - `/admin`, `/admin/*` and `/api/admin/*` redirect to the Access login without a token, and `bun run posts list` works with the agent token.
   - In a browser, a long post renders with 26 highlighted code blocks and its table of contents, and client navigation to `/blog` works.
7. **Not done (owner):** an interactive admin smoke test through the Access login (edit, save, publish/unpublish a draft, upload).

**Left:**

- The staging stage was destroyed the same day (`alchemy destroy --stage staging`: 5 resources deleted; prod unaffected).
- PR #5 merged `effect-ui-rewrite` into `main` the same day, as merge commit `850178a`. It merged without CI: GitHub Actions was in an outage, and `main` has no required checks. `bun run check`, `typecheck` and `test` had passed locally on `560851c`; the later commits are docs only. The branch was then deleted.
- Rollback now needs the branch described in step 8. `b1be8a8` is still in `main`'s history.
