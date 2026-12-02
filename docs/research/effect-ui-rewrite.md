# Rewriting oscargabriel.dev on Effect + Effect UI

Research note, 2026-12-01. Research only: no code in this repo or in supervillain was changed.

**How to read the citations.** Code is cited as `repo@sha:path:line`. The repos and the commits read are listed in [Sources](#10-sources). Each conclusion carries a tag:

- **[V]** verified: read in the source, a shipped doc, or the npm registry.
- **[I]** inferred: reasoned from verified facts but not run or seen directly.

"Not found" means I looked and found nothing. The places I looked are listed.

> **Update 2026-12-02: Effect 4.2 shipped Effect UI.** `effect@4.2.0` (npm `latest`) exports `./ui`, `./ui/html`, `./ui/kit` and `./ui/testing`, and `@effect/ui-devtools@4.2.0` is on npm. Both were announced at https://effect.website/blog/effect-ui (dated 2026-11-27) [V].
>
> - **Done on the branch:**
>   - imports renamed per §4.1, with no other source changes needed to compile
>   - `effect`, `@effect/sql-d1`, the platform packages and `@effect/ui-devtools` pinned to exactly `4.2.0`
>   - the `pkg.pr.new` pins dropped
> - **Still open:** Alchemy has not caught up. npm `2.0.0-beta.87` has no Effect UI target, and `main` still matches `virtual:@effect/ui/server` and peers on `effect` 4.1.x. The Alchemy preview pins stay, with a one-line patch to `virtual:effect/ui/server` (`patches/alchemy-frontend-frameworks-effect-ui.patch`) [V].
> - **One runtime difference:** 4.2's Markdown parser accepts GFM task lists, and `ListItem` gained `checked`. Stored post documents from the old line no longer decode, so the read path now falls back to the body.
>
> Details are in `docs/issues/0001-effect-ui-preview-pins.md` and the migration log's "Effect 4.2" section. Points 1–3 below and the pinning advice in §1, §4.1, §5.1 and §7 describe 2026-12-01 and are kept as the record.

---

## 1. Summary and recommendation

**Effect UI can carry this site.** Every capability the site has today maps onto something in Effect UI, its kit, Effect's `HttpApi`, or code you already have. The one real content gap is that Effect UI's Markdown has no raw HTML. The hard parts of the site are on the server, and the server already runs on Effect. Drizzle `effect-d1`, `@effect/sql-d1`, the Access check, R2, KV and the services in `src/posts`, `src/media` and `src/github` carry over almost as they are.

**The timing is wrong for the brief's route, though.** Three things changed in the last week, and none of them is in the launch article:

1. **Effect UI moved into the Effect monorepo as `effect/ui` on 2026-12-01** [V]: `effect@f55b719` commit `855acf511`, "Move Effect UI into the effect monorepo as effect/ui (#11180)". The changeset says the code will ship inside the `effect` package as `effect/ui`, `effect/ui/html`, `effect/ui/kit` and `effect/ui/testing`, and that "its API is unstable and may change in minor releases" (`effect@f55b719:.changeset/effect-ui.md:1-19`). The standalone `Effect-TS/ui` repo has had no commits since (last commit `9a74c82`, 12:28 +1300 the same day) [V]. The `@effect/ui@<sha>` pkg.pr.new pin that supervillain uses now points at a dormant line.
2. **No published `effect` release contains `effect/ui` yet** [V; superseded 2026-12-02: `effect@4.2.0` does]. npm `latest` is `effect@4.1.7` (2026-11-27), and its `exports` have `./jose`, `./http-api` and `./rpc` but no `./ui` (checked in this repo's `node_modules/effect/package.json`). The release queue holds 34 `"effect": minor` changesets (`effect@f55b719:.changeset/*.md`), so the next release is likely a minor that brings `effect/ui` [I].
3. **Alchemy's Effect UI deploy target isn't published, and it already lags the move** [V]. `Cloudflare.Website.EffectUI` landed on Alchemy main on 2026-11-27 (`alchemy@9c58f00` commit `7efd4297a0`), after the latest npm release, `2.0.0-beta.87` (2026-11-12). It matches the old module id `virtual:@effect/ui/server` (`alchemy@9c58f00:packages/frontend-frameworks/src/effect-ui/cloudflare.ts:23,76-82`). The monorepo plugin now emits `virtual:effect/ui/server` (`effect@f55b719:packages/effect/src/ui/html/HtmlServerVite.ts:255-256`). Until Alchemy updates that string, its Worker wiring silently skips an `effect/ui` app [I: the check returns early on a mismatch; not run].

**None of that blocks starting now, because the old standalone line still installs and matches Alchemy's preview** (added 2026-12-01 after a follow-up check) [V]:

- The final standalone snapshot, `9a74c82`, is still served by pkg.pr.new for `@effect/ui`, `@effect/ui-kit` and `@effect/ui-devtools` (HTTP 200, `application/tar+gzip`). Its peer ranges are `effect ^4.1.4` (ui), `^4.1.6` (kit) and `^4.1.4` (devtools), so it runs on the installed `effect@4.1.7`. Use it rather than supervillain's `dec1ca9`, which is 117 commits older and lacks later hydration, lazy-child and `Router.settled` fixes (`git log dec1ca9..9a74c82`).
- The old line emits `virtual:@effect/ui/server`. That is exactly the id Alchemy's `Website.EffectUI` looks for (`alchemy@9c58f00:packages/frontend-frameworks/src/effect-ui/cloudflare.ts:23`), so the mismatch in point 3 only bites `effect/ui`, not the pinned line.
- Alchemy publishes preview builds of every `main` push to its own registry, `pkg.alchemy.run` (`alchemy@9c58f00:packages/pkg/README.md:5-11`, `.github/workflows/pkg.yml:39`). `https://pkg.alchemy.run/<name>/branch:main` redirects to a content-addressed tarball. The `@alchemy.run/frontend-frameworks` tarball includes `dist/effect-ui/cloudflare.js` with that module id. `alchemy`, `@alchemy.run/cloudflare`, `@alchemy.run/frontend-frameworks` and `@alchemy.run/drizzle` all peer on `effect ~4.1.7` and pin each other by tarball URL. Short-SHA tags returned 404 for the clone's `HEAD`, so pin the resolved `/-/<sha256>.tgz` URLs, not `branch:main`.
- Moving from the pinned line to `effect/ui` later looks mechanical. Comparing all 161 source files of `ui@9a74c82` with `effect@f55b719:packages/effect/src/ui`, no export was removed, three were added (`Component.KeepAliveOf`, `Query.SettableSignal`, `Router.unsettled`), and the sampled differences are JSDoc tags (`experimental` → `unstable`, `@since`) and import paths. Function bodies weren't reviewed line by line [V for the export lists, I for "mechanical"].

**Recommendation: do the rewrite now on the pinned standalone line, as one cutover from a branch.**

- Pin `@effect/ui`, `@effect/ui-kit` and `@effect/ui-devtools` at `9a74c82`, and the four Alchemy packages at the tarballs `branch:main` resolves to. Record both pins and their exit plan in an issue doc, as supervillain's issue 0006 does.
- Deploy with Alchemy's `Cloudflare.Website.EffectUI`. No hand-written Worker entry is needed while the module ids match.
- Move the API from oRPC to Effect `HttpApi` and the CLI to `HttpApiClient`, change the stored post format from HTML to a parsed Markdown document, and add tests and stricter lint as part of the same branch.
- Cut over in one deploy. Mixing React and Effect UI on one page buys little here (see [Risks](#7-risks)).
- Server-render the blog, projects and watching pages on a Worker. Prerender only the pages whose content never changes at runtime: home, CV, gallery and the 404 page.
- When an `effect` release exports `effect/ui` and Alchemy matches `virtual:effect/ui/*`, rename the imports and drop both pins.

---

## 2. Current inventory

Read at `site@b1be8a8` plus the uncommitted working tree. The working tree carries a dependency upgrade: HEAD pins `effect@4.1.2` and Alchemy `beta.85`, while the working tree pins `effect@4.1.7` and Alchemy `beta.87` (`git diff package.json`). The brief's version numbers match the working tree [V].

| Area | What's there | Evidence |
| --- | --- | --- |
| Framework | TanStack Start `1.170.0`, React 19, Vite 8, SSR on Workers via `Cloudflare.Website.Vite` | `package.json:44-46`, `alchemy.run.ts:105-129`, `vite.config.ts` [V] |
| Routes | `_book` layout with home, blog, `blog/$slug`, projects, cv, gallery and watching. Gallery and watching resolve but are kept out of the index. `/admin` plus `admin/posts/new` and `admin/posts/$id`. Server routes `/api/rpc/$`, `/api/admin/rpc/$`, `/media/$` and `/ingest/$` | `src/routes/*`, `src/components/leaf.tsx:11-17` [V] |
| Loaders | 6: blog index, post, projects, watching, admin, admin post | `grep loader src/routes` [V] |
| Data on the client | TanStack Query (`staleTime` 60 s), `defaultPreload: "intent"`, scroll restoration, view transitions, SSR handoff via `setupRouterSsrQueryIntegration` | `src/router.tsx:11-44` [V] |
| API | oRPC `2.0.0-beta.49` with `@orpc/effect`. Layers are built **per call** because "workerd pins I/O objects to the request that created them". Admin middleware verifies Access before any Layer is built | `src/rpc/base.ts:19-49` [V] |
| Isomorphic client | Server calls the router in process, browser calls over HTTP (`createIsomorphicFn`) | `src/rpc/client.ts:10-15` [V] |
| Storage | D1 via Drizzle `1.0.0-rc.5` `effect-d1` + `@effect/sql-d1`. R2 bucket `Media`. KV `RepoCache` | `src/db/db.ts`, `alchemy.run.ts:21-36` [V] |
| Posts | Markdown is rendered to HTML **on save** and stored in `posts.html`, with the table of contents in `posts.toc`. Uses `@tanstack/markdown` with `allowHtml: true`, heading ids from `github-slugger`, Twinkleplop fences, and outbound links opened in a new tab | `src/posts/render.ts:84-105`, `src/db/schema.ts:21-43`, `src/posts/admin-posts.ts:89-111` [V] |
| Post page | Stored HTML injected with `dangerouslySetInnerHTML` | `src/posts/post-article.tsx:60-64` [V] |
| Conflict-checked save | `baseUpdatedAt` sits in the `WHERE` clause, so a stale save returns `PostChanged`, which the API maps to HTTP 412 | `src/posts/admin-posts.ts:123-154`, `src/rpc/admin-router.ts:32-50` [V] |
| Admin UI | Client-only (`ssr: false`). Editor with lazy-loaded preview that re-renders on every keystroke through `useDeferredValue`. Navigation blocker, Ctrl+S, menus and alert dialogs, header-image upload | `src/routes/admin.tsx:19-35`, `src/admin/post-preview.tsx:15-61`, `src/admin/post-editor.tsx:119,451-507` [V] |
| Uploads | `Schema.File` body, sniffed image type, SHA-256 key, 5 MiB cap via an oRPC plugin | `src/media/media-store.ts:12-40`, `src/routes/api.admin.rpc.$.ts:8-11` [V] |
| Auth | Access app over `/admin`, `/admin/*` and `/api/admin/*`. The Worker re-verifies the JWT with `jose` (`createRemoteJWKSet`). A service token for agents. A dev bypass via `ALCHEMY_DEV_ACCESS` | `alchemy.run.ts:38-103`, `src/admin/access.ts` [V] |
| Theme | Inline `THEME_SCRIPT` in `<head>`, `useSyncExternalStore` toggle, override stored only while it differs from the system | `src/theme/theme.tsx:6-118`, `src/routes/__root.tsx:64` [V] |
| TOC | Scroll spy with a quarter-viewport line, collapsible h2 groups, a gliding manicule using `ResizeObserver` | `src/components/table-of-contents.tsx` [V] |
| Animation | Page-turn view transition only on path changes and never on phones. CSS `::view-transition-*` keyframes | `src/router.tsx:25-39`, `src/styles.css:441-480` [V] |
| UI kit | 11 shadcn wrappers over Base UI (alert-dialog, button, dropdown-menu, field, input-group, input, label, separator, skeleton, textarea, toggle). 10 Phosphor icons in 5 files. `shadcn/tailwind.css` supplies `data-open`-style variants | `src/components/ui/*`, `node_modules/shadcn/dist/tailwind.css` [V] |
| Analytics | Cookieless PostHog, loaded lazily on the client, proxied through `/ingest` (only capture and asset paths are allowed) | `src/analytics/posthog.ts:52-77`, `src/routes/ingest.$.ts` [V] |
| Env | Varlock (`.env.schema`). `src/env.ts` proxies `cloudflare:workers` `env` with a top-level import | `.env.schema`, `src/env.ts:1-14` [V] |
| Tooling | Bun. TS `7.0.2` patched with `effect-tsgo patch --typescript --no-oxlint`, so **Oxlint gets no Effect rules today**. Ultracite `8.3.2` with presets `core`, `react`, `tanstack`, `shadcn` and `antiSlop`. 5 vendored anti-slop Effect rules. TanStack Devtools with only the Router panel. No CI directory | `package.json:13`, `oxlint.config.ts`, `tools/oxlint` [V] |
| Tests | None (`find -name '*.test.*' -o -name '*.spec.*'` is empty outside `node_modules`) | [V] |
| CLI | `scripts/posts.ts` pulls and pushes Markdown files with frontmatter through the admin API, sending `updatedAt` as the conflict base. Types come from `InferRouterInputs<typeof adminRouter>`. Agents use it through `.agents/skills/blog-posts` | `scripts/posts.ts:1-50` [V] |
| Design docs | `DESIGN.md` ("The Commonplace Book") and `PRODUCT.md` hold the design intent. **`AGENTS.md` is only the Ultracite code standards**, not design intent, which differs from the brief | `AGENTS.md:1-126`, `PRODUCT.md:47-51` [V] |

One product principle matters directly for the rewrite: "The reader gets a finished page. Posts are rendered when saved, so readers only ever load stored HTML." (`PRODUCT.md:50`) [V].

---

## 3. Feature-map table

Effect UI paths cite the standalone repo `ui@9a74c82`, which is the code supervillain runs. The monorepo copy is the same code under `effect/ui/...`; the renames are listed in §4.

| Capability today | Effect UI counterpart | Status |
| --- | --- | --- |
| File routes and the `_book` layout | `Route.union({...})` with typed params, a root component holding `route` in its Model, and pages as children (`sv@05ddbf7:packages/site/src/Route.ts`; `ui@9a74c82:LLMS.md:1145-1235` for the `pages/` layout). Layouts are plain components that wrap children; there is no file-based router [V] | Maps |
| Prefetch on hover (`defaultPreload: "intent"`) | `Router.prefetch(AppRoute, { Post: ({params}) => [Router.page(PostPage, ...)] })` (`ui@9a74c82:packages/ui/src/Router.ts:1270-1330`) [V] | Maps |
| Scroll restoration, hash scrolling | Built into the router, with `{ scroll }` on navigation (`Router.ts:3-37,143`) [V] | Maps |
| SSR vs prerender per route | `HtmlServerVite.plugin` serves every request through the server entry. The `prerender` export lists the paths written to `.html` at build time; with `serverOutDir` the rest stay dynamic (`packages/ui/src/html/HtmlServerVite.ts:7-34`). Per route = whether the path is in `prerender` [V] | Maps |
| Status codes (404 for a missing post) | `layerHttp` answers 404 for the catch-all route and lets `status(route, rendered)` override it. `rendered.model` exists for "a 404 for a missing record" (`HtmlServerHttp.ts:55-57`, `HtmlServer.ts:86-88`). The Model must learn of the missing post through a query `onChange` message, since Models never hold fetched data (`LLMS.md:573-586`) [V for the API, I for the wiring] | Maps, needs care |
| Head, meta, OG, canonical | A component's `head` option returning `Head.title`, `HtmlHead.meta`, `HtmlHead.link`, `HtmlHead.jsonLd` and `HtmlHead.lang`. Rendered server-side into `rendered.head` (`HtmlServer.ts:89-92`). Supervillain builds every OG and Twitter tag plus the canonical this way (`sv@05ddbf7:packages/site/src/Meta.ts:155-215`) [V] | Maps |
| Loaders and TanStack Query | `Query.Service` classes declared in a component's `queries`. Results sit beside the Model and the server ships settled entries in page state (`LLMS.md:557-603`). There are no route loaders: the page's `queries` are the loader [V] | Maps |
| SSR handoff (`react-router-ssr-query`) | Built in: `~query` entries in `state`, hydrated fresh unless the render was `static` (`HtmlServer.ts:76-92,150-158`) [V] | Maps |
| Mutations | `Command.Service` with `args`, `success` (the component's message), `mode: "concurrent" \| "switch" \| "queue"` and `group` (`Command.ts:214,293-318`; `LLMS.md:285-319`) [V] | Maps |
| Invalidation | `invalidates: () => [Tag]` on a Command, or `Query.invalidate` (`LLMS.md:293-301,391-396`) [V] | Maps |
| Optimistic updates (publish and unpublish in the list) | `optimistic: (args) => [Query.patch(...)]` on a `Command.Service` (`LLMS.md:688-699`) [V] | Maps |
| Admin live preview | `MarkdownParser.parseMarkdown` is dependency-free and runs in the browser (`MarkdownParser.ts:1-16`; `ai-docs/src/10_ui/47_markdown.ts:118-133`). Render with `Markdown.view`. Load the editor with `Component.lazy` so readers never download it (`LLMS.md:1300-1352`) [V]. Parsing on every keystroke vs debounced is untested [I] | Maps |
| Conflict-checked save | Server logic unchanged. The client sends `baseUpdatedAt`, and the Command matches the 412 into `FailedSavePost({ reason: "changed" })` (`LLMS.md:293-316` pattern) [I] | Maps |
| Unsaved-changes guard (`useBlocker`) | `Router.blocked(key, onAttempt)` subscription plus `Router.Retry`. `BrowserRouter` adds a `beforeunload` warning while a block is held (`Router.ts:740-790`, `html/BrowserRouter.ts:42-46,150-152,400-412`) [V] | Maps |
| Ctrl+S | `HtmlSubscription.onDocument("keydown", ...)` or `HtmlSubscription.shortcuts` (`LLMS.md:1003-1023`) [V] | Maps |
| File uploads | Kit `FileDrop` (`accept`, `maxSize`, `Picked` and `Rejected` events) and `HtmlFiles` for pickers (`ui-kit/README.md` list; `LLMS.md:1429-1435`). Server: `HttpApiSchema` multipart (`effect@f55b719:packages/effect/src/http-api/HttpApiSchema.ts:1244-1323`) [V] | Maps |
| Access auth | Unchanged at the edge (Alchemy `Access.Application`). Verify the JWT on the server with `effect/jose`, which already ships in `effect@4.1.7` (`Jwks.layerRemote`, `Jwt.verifyWithKeySet`; `node_modules/effect/src/jose/Jwks.ts:435`, `Jwt.ts:361`), replacing the `jose` dependency [V]. Effect UI's `examples/auth` is a client-side `localStorage` session demo and doesn't fit edge auth (`examples/auth/src/auth/services/SessionStore.ts`) [V] | Maps |
| Admin client-only (`ssr: false`) | `Component.provide(..., { server: false })`: "the server never builds it and renders the component like one whose Layer missed the budget, and the client builds the instance fresh" (`packages/ui/src/Component.ts:5034-5038`) [V] | Maps |
| Dark theme with no flash | Keep the inline script in `index.html`, which is the SSR template (`HtmlServerVite.ts:9-14`). Don't hand the `dark` class to `HtmlHead.htmlClass`: the host removes any class an entry contributed once no entry does, but "tokens no entry ever contributed are never touched" (`html/HtmlHead.ts:390-410`) [V]. Toggle with a Command that flips the class, and follow the system with `HtmlSubscription.onMediaQuery` (`HtmlSubscription.ts:910`) [I] | Maps |
| Analytics (PostHog) | `posthog-js` is framework-free. Start it in the client entry after `HtmlHydrate.hydrate`, as today's `useEffect` does. The `/ingest` proxy becomes one `HttpRouter` route [I] | Maps |
| Markdown renderer | `Markdown.view` over a `Markdown.Document`, which is CommonMark plus GFM tables, strikethrough and autolinks. **No raw HTML, reference links, footnotes or task lists**: the parser rejects them (`Markdown.ts:1-10`, `MarkdownParser.ts:1-16`) [V]. `@tanstack/markdown` renders HTML strings, and Effect UI has no API to inject an HTML string: searching `html/Html.ts`, `View.ts`, `BrowserHost.ts` and `ai-docs` for `innerHTML`, `unsafeHtml`, `raw html` and `dangerous` found nothing [V] | **Gap** (raw HTML). Workaround: store the parsed document, see §4 |
| Heading ids and TOC data | Override the `Heading` view and compute the slug, as supervillain's `anchorOf` does (`sv@05ddbf7:packages/site/src/Prose.ts:8-52`). `github-slugger` can stay [V for the pattern] | Maps |
| Outbound links in a new tab | Override the `Link` view (`Markdown.ts:592-624`) [V] | Maps |
| Twinkleplop highlighting without React | Twinkleplop has no React dependency, and each language exports `tokenize` (raw `Uint32Array` tokens plus `token_types`) beside the HTML-string `language()`. `TokenView` and `tokens_to_named` read them (`node_modules/@twinkleplop/core/dist/types.d.ts:200-262,293-300`, `@twinkleplop/typescript/dist/types.d.ts:4-6`) [V]. A `CodeBlock` view can emit `h.span.class(type)` per token. The launch site does the same with Shiki tokens computed at build time (`ui@9a74c82:examples/launch/vite.config.ts:103-124`) [V]. Tokens should be computed **at save time and stored**, because the client re-runs the view to hydrate [I] | Maps, with a schema change |
| TOC scroll spy | A custom `Subscription.make` over `Stream.fromEventListener(window, "scroll")`, exactly as the launch site's nav does (`examples/launch/src/nav/Nav.ts:33-52`) [V]. There is no built-in scroll subscription: `WindowEvents` has only `focus` and `blur` (`HtmlSubscription.ts:80-83`) [V]. The gliding manicule becomes a `Mount` that measures (`LLMS.md:983-1001`) [I] | Maps |
| Visited-post dagger (`localStorage`) | Read it in a Command from `init`. No Command runs on the server (`HtmlServer.ts:7`), so server and client agree on first render [V for the rule, I for the design] | Maps |
| Page-turn view transition | `$.viewTransition([...types])` in `update`, run by `BrowserHost` (`ai-docs/src/10_ui/32_view-transitions.ts`). Call it only on path changes and only when an `onMediaQuery`-fed Model flag says "not phone" [V for the API, I for the wiring] | Maps |
| Images (`/media/$`, `fetchPriority`) | `h.img.attrs({...})`. The R2 route moves to an `HttpRouter` route. `HtmlImages` exists for preloading (`html/HtmlImages.ts`) [V] | Maps |
| Tailwind animations (`tw-animate-css`) | CSS-only, so framework-neutral [I] | Maps |
| shadcn and Base UI components | Kit components are **ports of Base UI**: the monorepo ships a `port-base-ui-component` skill for exactly that (`effect@f55b719:.agents/skills/port-base-ui-component/SKILL.md:1-15`) [V]. See §4 for the per-component map | Maps, restyle needed |
| Phosphor icons (React) | Inline SVG via `h.svg`/`h.path` (`LLMS.md:1416-1419`). The launch site uses `lucide`, the vanilla build (`examples/launch/package.json`) [V]. A vanilla Phosphor package wasn't checked: **not found** in `node_modules/@phosphor-icons` (only `react` is installed) | Maps |
| Fonts (fontsource) | CSS imports through Vite, unchanged [I] | Maps |
| TanStack Devtools | `@effect/ui-devtools`: an overlay through `DevToolsVite.plugin` in `vite dev` only, plus an MCP server on `127.0.0.1:4774/mcp` (`packages/ui-devtools/README.md:5-44,89-141`) [V] | Maps, richer |

---

## 4. Proposed architecture

### 4.1 Package names after the move

Verified by comparing the two repos [V]:

| Standalone (`@effect/ui@sha`, what supervillain pins) | Monorepo (next `effect` release) |
| --- | --- |
| `@effect/ui`, `@effect/ui/html`, `@effect/ui/testing`, `@effect/ui/html/testing` | `effect/ui`, `effect/ui/html`, `effect/ui/testing`, `effect/ui/html/testing` (`node_modules`-free check: `effect@f55b719:packages/effect/package.json` exports) |
| `@effect/ui-kit` | `effect/ui/kit` |
| `virtual:@effect/ui/document`, `virtual:@effect/ui/server` | `virtual:effect/ui/document`, `virtual:effect/ui/server` (`packages/effect/src/ui/html/HtmlServerVite.ts:255-256`) |
| `@stability experimental` (953 exports) | `@stability unstable` (953 `@stability unstable` tags in `packages/effect/src/ui`) |
| `@effect/ui-devtools` (pkg.pr.new) | `@effect/ui-devtools`, versioned with `effect` (`.changeset/config.json` `fixed` group) |

Write the rewrite against the pinned `@effect/ui@9a74c82` line, because no published `effect` has `effect/ui` yet and Alchemy's target only matches the old module ids (§1). Porting to `effect/ui` later is the rename in this table [I].

**Done 2026-12-02 on `effect@4.2.0`** [V]. The rename in this table was the whole port: `tsc` passed with no other source edits. The one behaviour change was in the Markdown document schema (`ListItem.checked`), covered in the update at the top of this note. The `virtual:effect/ui/server` id needed the Alchemy patch.

### 4.2 Runtime shape

One Worker, built by Vite with `HtmlServerVite.plugin({ entry, serverOutDir })` and deployed by Alchemy [V for the mechanism, I for the fit]:

```text
Request ─▶ Workers static assets (prerendered .html, JS, CSS, fonts)
             │ no matching file
             ▼
           Worker fetch ─▶ HttpRouter (default export of src/entry.server.ts)
                             ├─ /api/*          HttpApi: public posts, projects, watching
                             ├─ /api/admin/*    HttpApi: admin (Access JWT middleware)
                             ├─ /media/*        R2 passthrough
                             ├─ /ingest/*       PostHog relay
                             └─ GET *           page render (blog, post, projects, watching, admin shell)
```

- **Generated Worker.** Alchemy's target makes a Worker whose `fetch` is `(request) => handler(request)` and re-exports the server module (`alchemy@9c58f00:packages/frontend-frameworks/src/effect-ui/cloudflare.ts:128-135`). Assets are served first and unmatched requests reach the handler (`packages/cloudflare/src/Website/EffectUI.ts:26-35`) [V].
- **Bindings must be imported lazily.** "The build imports the server entry in Node to prerender, where [`cloudflare:workers`] doesn't exist: import it when a request arrives" (`alchemy@9c58f00:packages/cloudflare/src/Website/EffectUI.ts:72-75`; `ui@9a74c82:packages/ui/src/html/HtmlServerVite.ts:70-72`). Alchemy's fixture does `Effect.promise(() => import("cloudflare:workers"))` per request (`packages/integration-tests/test/Cloudflare/Website/effect-ui-env/src/entry.server.ts:11-21`) [V]. Today's `src/env.ts:1` imports it at the top level, and `db.ts`, `media-store.ts` and `access.ts` reach it through that module, so **the env module has to change** [V].
- **Per-request services.** `layerHttp` "captures the component's services when it is built", and "a service provided to the Layer is shared by every request. Render with `HtmlServer.renderToHtml` in your own handler when a service belongs to the request" (`HtmlServerHttp.ts:59-66`) [V]. The Worker handler is also built once and reused (`web ??= toWebHandler(...)`, `HtmlServerVite.ts:319-323`) [V]. The current code builds D1-backed Layers per call for workerd's I/O pinning (`src/rpc/base.ts:19-30`) [V]. So the page route should be a custom `GET *` handler that resolves the route and calls `renderToHtml` inside `Effect.scoped(Layer.build(PerRequest))`. That keeps today's per-request guarantee. Whether a shared `D1Client` would actually break under workerd is untested [I].
- **SSR data path.** Mirror `examples/domains`. The server provides the in-process service Layer, and the client provides an `HttpApiClient`-backed Layer of the same service tag (`ui@9a74c82:examples/domains/src/entry.server.ts:26-33`, `entry.client.ts:58-64`, `services/Domains.ts:156-176`, `queries/SearchDomains.ts`) [V]. This replaces `createIsomorphicFn` in `src/rpc/client.ts`.
- **Rendering mode per route:**

  | Route | Mode | Why |
  | --- | --- | --- |
  | `/`, `/cv`, `/gallery`, `/404` | prerender | No runtime data. `/404` plus `notFoundHandling: "404-page"` as supervillain does (`sv@05ddbf7:packages/site/alchemy.run.ts:18-22`, `src/entry.server.ts:28-35`) [V] |
  | `/blog`, `/blog/:slug` | SSR | Publishing changes them at runtime. A prerendered page is "static", so the client refetches every entry on hydrate anyway (`HtmlServer.ts:150-158`) [V] |
  | `/projects`, `/watching` | SSR | GitHub stats (KV cache) and Letterboxd diary change [V: `src/github/github.ts`, `src/watching/letterboxd.ts`] |
  | `/admin/**` | SSR shell, client-built body | Access gates the paths at the edge. The admin page's Layer is `{ server: false }`, and the page is `Component.lazy` so its chunk (editor, parser, Twinkleplop) never loads for readers (`Component.ts:5034-5038`, `LLMS.md:1300-1362`) [V] |

### 4.3 Server and API

**Recommendation: replace oRPC with Effect `HttpApi`** [I: a judgment call, reasons below].

- `@orpc/tanstack-query` is a TanStack Query adapter (`src/rpc/client.ts:5,19`), and TanStack Query leaves with React [V]. What oRPC would keep doing is transport and typing, which `HttpApi` provides in-house.
- `HttpApi` gives one definition for the server (`HttpApiBuilder`), the browser and the CLI (`HttpApiClient`), and in-memory tests (`HttpApiTest`). It also does multipart and OpenAPI (`effect@f55b719:packages/effect/src/http-api/*`; `node_modules/effect/AGENTS.md:362-371`) [V]. It's the route the launch article and `examples/domains` both take ("a server-rendered domain search app with a shared `HttpApi`", article line 677) [V].
- **`HttpApi` vs `Rpc`:** both exist (`effect/rpc` has `RpcServer`, `RpcClient` and `RpcTest`) [V]. `HttpApi` fits Access better, because Access gates by **path** (`alchemy.run.ts:62-67`) and REST paths under `/api/admin/*` match that 1:1. `Rpc` would multiplex over one path, which also sits under the prefix, so either works [I].
- **Errors map onto today's contract:** `PostChanged` → 412, `SlugTaken` → 409, `PostIdNotFound` → 404, `UnsupportedImage` → 415, via `HttpApiSchema.status(...)` as `examples/domains/src/api/DomainsApi.ts:15` does with 503 [V for the API, I for the mapping].
- **Admin middleware:** an `HttpApiMiddleware` that runs `verifyAdmin` before handlers. `verifyAdmin` should use `effect/jose` instead of `jose` [I].
- **Body cap:** oRPC's `RequestLimitHandlerPlugin` goes away. Multipart limits (`HttpApiSchema.asMultipartStream(options)` takes `withLimits` options, `HttpApiSchema.ts:1321`) or an explicit `content-length` check replace it [V for the option, I for sufficiency].

**`scripts/posts.ts`** keeps its commands, file format and `updatedAt` conflict base. Only its transport changes, from `createORPCClient` + `InferRouterInputs` (`scripts/posts.ts:26-48`) to `HttpApiClient.make(AdminApi)` with `FetchHttpClient`, adding the two `CF-Access-Client-*` headers [I]. The `blog-posts` agent skill doesn't change, because the command line doesn't [I].

### 4.4 Data layer

**Drizzle `effect-d1` and `@effect/sql-d1` stay** [V for the compatibility, I for "no changes needed"]:

- `drizzle-orm` peers on `effect >=4.0.0` and `@effect/sql-d1 >=4.0.0`, and `@effect/sql-d1@4.1.7` peers on `effect ^4.1.7` (`node_modules/drizzle-orm/package.json`, `node_modules/@effect/sql-d1/package.json`) [V].
- `@effect/sql-d1` is in Effect's `fixed` release group, so it will release in lockstep with the `effect` that carries `effect/ui` (`effect@f55b719:.changeset/config.json`) [V]. If you pin an `effect` monorepo snapshot before the release, take `@effect/sql-d1` from the **same** snapshot so only one `effect` gets installed. Supervillain's ADR 0009 records that duplicate Effect instances break service identity (`sv@05ddbf7:docs/adr/0009-strict-checks-effect-style-bun-catalog.md:11`) [V].
- **Content schema change:** add `doc` (the JSON of `Markdown.encodeDocument`) and `code` (Twinkleplop tokens per code-block occurrence). Keep `toc`, compute both on save, and retire `html` after a backfill migration that re-parses every `body`. This keeps the "rendered when saved" principle, with "rendered" meaning "parsed and highlighted" [I]. `Markdown.encodeDocument` and `decodeDocument` are a Schema codec (`Markdown.ts:499-555`) [V].
- The orphan `arms` table and its migrations stay as they are (`src/db/schema.ts:45-68`) [V].

### 4.5 UI kit and styling

**Tailwind v4 works with `.class()`** [V]. Both `examples/launch` and `examples/domains` use `@tailwindcss/vite` with class strings in `.ts` views (`examples/launch/vite.config.ts:1-4,226`, `examples/domains/vite.config.ts`). `.class(...tokens)` appends tokens and skips `false`, `null`, `undefined` and `""` (`html/Html.ts:1208,1537`). It does **not** merge conflicting utilities, so variant composition that leans on tailwind-merge needs explicit ordering. The current code uses `cn`, not tailwind-merge (`package.json:47`) [V].

`src/styles.css` carries over except `@import "shadcn/tailwind.css"`. That file defines the `data-open`/`data-state` custom variants and the accordion keyframes (`node_modules/shadcn/dist/tailwind.css:1-40`) [V]. The kit emits Base-UI-style attributes (`data-popup-open`, `data-starting-style`, `data-highlighted`, `data-side`, `data-disabled`, `data-pressed`; grep of `ui-kit/src/{Dialog,Menu,AlertDialog,Toggle}.ts`) [V], so re-declare the few variants the admin uses against those names [I].

**What happens to each shadcn wrapper** [V for kit membership via `ui-kit/README.md#components`, I for effort]:

| shadcn wrapper   | Effect UI                                     |
| ---------------- | --------------------------------------------- |
| `alert-dialog`   | kit `AlertDialog`                             |
| `button`         | kit `Button`, or `h.button`                   |
| `dropdown-menu`  | kit `Menu`                                    |
| `field`, `label` | kit `Field`                                   |
| `input`          | kit `Input`                                   |
| `input-group`    | markup around kit `Input` (no kit equivalent) |
| `separator`      | kit `Separator`                               |
| `skeleton`       | a plain view function                         |
| `textarea`       | `h.textarea` (no kit `Textarea`)              |
| `toggle`         | kit `Toggle`                                  |

The 11 files become about 6 small "styled kit" view functions in `src/components`, the folder `LLMS.md:1191-1199` recommends. `components.json`, `shadcn`, `@shadcn/lint`, `class-variance-authority` and `@base-ui/react` leave [I].

### 4.6 Proposed tree

Follows `LLMS.md:1145-1261` [V for the convention]:

```text
src/
  entry.client.ts       hydrate + BrowserRouter + PostHog start + DevTools in dev
  entry.server.ts       HttpRouter Layer: HttpApi + media + ingest + page render; `prerender`
  routes.ts             AppRoute
  App.ts                root: book layout, view transitions, theme
  domain/               Post, Media, Project, TocEntry, errors, Query tags
  queries/              ListPosts, GetPost, ListProjects, GetDiary, admin queries
  api/                  PublicApi, AdminApi (HttpApi definitions, shared with the CLI)
  server/               HttpApiBuilder groups, Access middleware, per-request env Layer
  posts/ media/ github/ watching/ db/   existing Effect services, mostly unchanged
  components/           Leaf, Toc, Plate, ThemeToggle, styled kit wrappers
  pages/                Home, blog/BlogIndex, blog/PostPage, Projects, Cv, Gallery, Watching
  pages/admin/          AdminLayout, PostEditor (Component.lazy)
```

---

## 5. Tooling

### 5.1 Bun catalog and pinning

Supervillain pins the coupled toolchain in the root `package.json` `workspaces.catalog`, including `@effect/ui` as a pkg.pr.new URL at `dec1ca9` and TS `7.1.0-beta` with `tsrs 7.1.0-beta.tsrs3`. It also overrides `effect` to one version (`sv@05ddbf7:package.json:5-62`) [V]. `dec1ca9` is 117 commits behind the standalone repo's final commit (`git rev-list --count dec1ca9..9a74c82`) [V].

For a single-package repo:

- A catalog is optional. The same discipline works with exact versions plus an `overrides: { "effect": "<x>" }` to stop duplicates [I].
- **Now:** pin `https://pkg.pr.new/Effect-TS/ui/@effect/ui@9a74c82`, `@effect/ui-kit@9a74c82` and `@effect/ui-devtools@9a74c82` (all three fetched, HTTP 200), keep `effect@4.1.7`, and pin `alchemy`, `@alchemy.run/cloudflare`, `@alchemy.run/frontend-frameworks` and `@alchemy.run/drizzle` to the `https://pkg.alchemy.run/<name>/-/<sha256>.tgz` URLs that `branch:main` resolves to (§1) [V].
- **After the release (done 2026-12-02 for Effect):** `effect`, `@effect/sql-d1`, `@effect/platform-*` and `@effect/ui-devtools` are pinned to `4.2.0`, with `overrides` keeping one copy of each, because the Alchemy tarballs pull in `@effect/sql-d1@4.1.7` and `@effect/platform-node@4.1.7`. Alchemy is still a preview tarball plus a patch, because no Alchemy build matches the new ids yet. The original advice was: pin `effect` and `@effect/ui-devtools` to the same exact version and return Alchemy to an npm version. A monorepo snapshot (`https://pkg.pr.new/Effect-TS/effect/effect@<sha>`) is the alternative if Alchemy updates its module ids first; its URL shape is inferred from `.github/workflows/snapshot.yml` and wasn't fetched [I].
- Record the pin and its exit plan in an issue doc, as supervillain's issue 0006 does (`sv@05ddbf7:docs/issues/0006-effect-ui-preview-pin-and-html-marker.md:7-14`) [V].

### 5.2 TypeScript 7, tsrs, effect-tsgo

- **Required:** add `exactOptionalPropertyTypes: true`. Without it some component types infer too widely and mounting fails to type-check (`ui@9a74c82:README.md:75-88`). The current `tsconfig.json` doesn't set it, so expect fallout in the existing server code too [V].
- `jsx: "react-jsx"`, `@/*` paths and `@cloudflare/workers-types` mostly stay. JSX goes. Effect UI recommends `package.json` `imports` (`#domain/*`, `#queries/*`, `#components/*`) instead of `paths` (`LLMS.md:1204-1228`) [V].
- `effect-tsgo` 0.74.1 supports TypeScript `7.0.2`/`7.1.0-beta`, tsrs `7.1.0-beta.tsrs2/4/5`, **Oxlint `1.93`–`1.95`** and tsgolint `7.0.2006/2009` (`node_modules/@effect/tsgo/README.md:5-14`) [V]. The site has `oxlint ^1.96.0`, which is why `prepare` uses `--no-oxlint` today [I]. To get Effect rules in Oxlint, pin Oxlint to a supported version and switch `prepare` to `effect-tsgo patch --oxlint` (supervillain also adds `--tsrs`, `sv@05ddbf7:package.json:39`) [V for supervillain, I for this repo].
- tsrs is optional. Supervillain type-checks with `tsc -b` and uses tsrs through the patch (`AGENTS.md:37`) [V]. `effect-tsgo tsrs` and `--tsrs-lint` run patched builds without touching `node_modules` (`@effect/tsgo/README.md:38-63`) [V].
- Language service: `effect/ui` is `@stability unstable` after the move [V]. Add `"effect/ui"` to `allowedUnstableApis`, which already lists `effect/http` and `@effect/sql-d1/D1Client` (`tsconfig.json:26`), and `effect/http-api` and `effect/jose` [I: the option is how supervillain admits `effect/http`, `effect/rpc` and others, `sv@05ddbf7:tsconfig.base.json:26`]. Supervillain, on the experimental standalone build, turns `effecttsgo/experimental-api-usage` off per path instead (`sv@05ddbf7:oxlint.config.ts:158,168`) [V].

### 5.3 Oxlint, Ultracite and anti-slop

Drop [V for what exists, I for the decision]:

- The Ultracite `react`, `tanstack` and `shadcn` presets and the `shadcn` JS plugin (`oxlint.config.ts:1-17`).
- `react/function-component-definition`.
- The TanStack `only-throw-error` allowance.
- The `no-use-before-define` tweak for route files.
- The `src/components/ui/**` ignore and `@shadcn/lint`.

Re-check `func-style: ["error", "declaration"]` (`oxlint.config.ts:54`). Effect UI view helpers are written as `const Card = <M>(h) => ...` (`LLMS.md:510-536`), so confirm the rule accepts them before keeping it [I].

Keep:

- Ultracite `core` and `antiSlop`.
- The 5 vendored anti-slop Effect rules.
- `max-classes-per-file: off` and `unicorn/throw-new-error: off`.

Add, from supervillain (`sv@05ddbf7:oxlint.config.ts:1-143`) [V]:

- `@effect/tsgo/oxlint-presets` `recommended`.
- The strict `effecttsgo/*` rules: `global-date-in-effect`, `global-fetch-in-effect`, `strict-effect-provide` and the rest of that block.
- `denyWarnings: true` and `reportUnusedDisableDirectives: "error"`.
- More vendored anti-slop rules where they earn their keep, such as `no-conditional-spread` and `max-ternary-depth: 1`. Vendor them with the repo's `install-anti-slop` skill [I].

Ultracite has no Effect or Effect UI preset. Its preset folders are `angular … vue`, listed from `node_modules/ultracite/config/oxlint` [V].

### 5.4 Tests

The site has none today [V].

- **Runner: `bun test`.** The Effect UI harnesses don't import Vitest at runtime; the only Vitest references in `packages/ui/src/testing` and `html/testing` are in JSDoc. They're plain Effects [V]. Supervillain runs `HtmlPlay` under `bun:test` with `TestHost.layer()`, `Router.memory`, `TestClock` and a hand-written `Html.Host` stub, via `Effect.scoped` plus `Effect.runPromise` (`sv@05ddbf7:packages/site/test/play.test.ts:1-38`) [V]. The current API also ships `TestHtmlHost` (`ui@9a74c82:packages/ui/src/html/testing/TestHtmlHost.ts`), which may replace that stub [I].
- **What each harness needs** [V]:
  - **Story:** no runtime. Tests `update` and Commands as data.
  - **Scene:** a view plus mounts.
  - **Play:** a whole-app flow on `TestHost`.
  - **`ssr`:** renders on the server, hydrates in a fresh document, and fails on adoption, head or fetch drift (`html/testing/Ssr.ts:1-25`).

  Play and `ssr` need `TestHost.layer()`, and `ssr` needs a DOM: "a `// @vitest-environment happy-dom` comment" (`README.md:137`). Under Bun, `ssr` tests need happy-dom registered globally, or run just those under Vitest + `@effect/vitest` as Effect UI's own examples do [I].

- **API:** `HttpApiTest` for handlers in memory, with no server or DB (`node_modules/effect/AGENTS.md:366-371`) [V].
- **Copy and head tests**, like supervillain's `meta.test.ts`, which asserts `rendered.head` per URL (`sv@05ddbf7:packages/site/test/meta.test.ts:1-30`) [V]. That's the cheapest SEO regression guard for the cutover [I].

### 5.5 DevTools, MCP, CI, Varlock

- **DevTools:** `DevToolsVite.plugin()` runs only in `vite dev` and adds nothing to builds, previews or tests. It also gives hot reload that keeps each root's Model (`packages/ui-devtools/README.md:5-27`) [V]. The MCP server is at `http://127.0.0.1:4774/mcp`, on loopback with no token, and `dispatch: true` is opt-in (`README.md:89-141`). Add it to `.mcp.json` for agents [V]. The launch site ships `DevTools.layer` in **production** (`examples/launch/src/main.ts:17-21`) [V]; for this site, keep it dev-only [I].
- **Alchemy dev runs the Worker in workerd.** The plugin's own Node middleware stands down (`alchemy@9c58f00:packages/frontend-frameworks/src/effect-ui/cloudflare.ts:62-65,114-126`). The DevTools overlay is client-side and should be unaffected [I].
- **CI:** there's none today [V]. Copy the shape of supervillain's `site-deploy.yml`: credentials check, `bun install --frozen-lockfile`, `bun run check`, `bun test`, then build and `alchemy deploy`. Secrets come from GitHub (`sv@05ddbf7:.github/workflows/site-deploy.yml`) [V]. A frozen lockfile with a pkg.pr.new pin depends on pkg.pr.new staying up (`issue 0006:12`) [V].
- **Varlock stays.** `varlock run --inject vars -- alchemy …` doesn't care about the UI framework [I]. `VITE_POSTHOG_KEY` reaches the client through Vite. Alchemy's target also forwards `VITE_`-prefixed Worker env to dev (`cloudflare.ts:164-178`) [V].
- **Agent docs:** point `AGENTS.md` at `node_modules/effect/AGENTS.md`. The move extended Effect's `LLMS.md` and `ai-docs/src/90_ui/*` (`855acf511 --stat`), so after the release that file covers UI too [V]. Until then the standalone package ships `node_modules/@effect/ui/AGENTS.md` (`ui@9a74c82:README.md:139`) [V].

---

## 6. What to borrow from supervillain

**Carry over:**

- **Head and canonical helpers with tests** (`packages/site/src/Meta.ts`, `test/meta.test.ts`) [V].
- **Prerender list in `entry.server.ts`** with a guard that refuses to build empty content, plus a prerendered `/404` (`src/entry.server.ts:14-35`) [V].
- **`notFoundHandling: "404-page"` and `htmlHandling: "drop-trailing-slash"`** on the asset config. Add `_redirects` for any URL changes (`alchemy.run.ts:18-22`, `public/_redirects`) [V].
- **Hydration entry** that decodes the `#state` JSON with Schema instead of a cast (`src/entry.ts:10-33`) [V].
- **Markdown heading view** that assigns ids and collects anchors (`src/Prose.ts`) [V].
- **`bun:test` Play tests** with `TestHost`, `Router.memory` and `TestClock` (`test/play.test.ts`) [V].
- **Strict lint stance:** `denyWarnings`, `reportUnusedDisableDirectives`, the Effect presets, and coupled versions pinned together (ADR 0009) [V].
- **An issue doc per workaround with an exit plan** (issue 0006's format) [V].
- **A CI job that checks, tests and deploys** (`site-deploy.yml`) [V].
- **Build-time leak guard:** a plugin that fails the build if server-only modules land in the client bundle (`packages/site/vite.config.ts:24-78`) [V]. Useful for keeping Drizzle and D1 out of the browser [I].

**Leave behind:**

- **Zero comments** (ADR 0010) and the `htmlMarkerPlugin` it forces (issue 0006 §2). This repo's code relies on explanatory comments, and its `AGENTS.md:122` asks for them on complex logic. The marker plugin only exists to avoid a literal `<!--app-html-->` [V].
- **`StaticSite`-only deploy.** Supervillain's site is fully prerendered (`alchemy.run.ts:5-34`; ADR 0014) [V]. It answers the brief's question: **supervillain prerenders; it does not render on demand** [V]. This site needs a server for posts, the admin and the API [I].
- **Workspaces, the OpenTUI host and the domain-purity import boundaries.** These serve a multi-package app with a terminal UI [V for what they are, I for irrelevance]. The TUI's move from Solid to `@effect/ui-opentui` (`sv@05ddbf7` commit `6b305d3`) shows one component's logic can run on two hosts, which a content site doesn't need [I].
- **A stale pin.** Don't copy `dec1ca9`. Pin the final standalone commit, `9a74c82`, instead (§1) [V].

---

## 7. Risks

1. **Preview status and churn** [V]. "Its API is unstable and may change in minor releases" (`.changeset/effect-ui.md:8`). The standalone repo was 16 days old with 536 commits when it moved (first commit 2026-11-15, `git log`). The supervillain pin fell 117 commits behind in three days. Expect API breaks on routine upgrades. Budget for them, and keep the UI layer thin over Effect services you own [I].
2. **Two preview pins** [V]: `@effect/ui@9a74c82` from pkg.pr.new, and Alchemy from `pkg.alchemy.run` (§1). The standalone line is frozen, so a bug found in it stays unfixed until the move to `effect/ui`. `bun install --frozen-lockfile` depends on both registries staying up, the same risk supervillain records in issue 0006 [I]. **2026-12-02:** the Effect pin is gone (`effect@4.2.0` from npm). The Alchemy pin remains, now with a local patch, so only `pkg.alchemy.run` is still a second registry [V].
3. **Markdown vocabulary** [V]. The parser rejects raw HTML, footnotes, task lists and reference links (task lists parse from `effect@4.2.0` on, rendered with disabled checkboxes). Today's renderer allows HTML (`render.ts:90`). The two local post files use none of these (grep of `posts/*.md` for tags, `[^`, task boxes and reference definitions found only an inline-code false positive) [V]. The six published posts in prod D1 weren't checked (`PRODUCT.md:43`): **unknown**. Run the parser over every prod body before committing [I].
4. **Workers specifics** [V]. The build imports the server entry in Node. `cloudflare:workers` must be imported lazily. `layerHttp` shares services across requests, while today's code deliberately builds them per request. Get any of these wrong and you get build failures or cross-request I/O errors [I].
5. **Bundle size and performance** [V]. On js-framework-benchmark, Effect UI is 52.8 kB compressed vs React's 51.4 kB, with first paint at 381 ms vs 419 ms (`examples/launch/src/performance/Results.ts:104`; article line 649). Expect **no meaningful bundle win**. The reader bundle could still shrink by dropping TanStack Router and Query, Base UI and the React runtime in favour of one runtime that already includes routing, a query cache and the kit [I]. `Component.lazy` keeps the editor out of reader pages [V]. Don't force `effect/ui` into a vendor chunk (`LLMS.md:1344-1347`) [V].
6. **Hydration payload** [V]. Server state includes every settled query entry (`HtmlServer.ts:172-174`), so a long post ships its HTML **and** its document JSON. Today's SSR query handoff already ships `post.html` in the dehydrated cache [I]. Expect parity, not a regression. Measure it.
7. **SEO parity** [V]. Head tags render server-side, canonical included. URLs can stay identical. The risks are subtle drift (trailing slashes, 301 vs 302 for invalid search params, `HtmlServerHttp.ts:46-50`) and 404 status wiring (§3). Guard both with head and status tests [I].
8. **What the rewrite gives up** [V for the facts, I for the weighting]:
   - TanStack's file routing and generated route tree.
   - The React ecosystem. Phosphor React needs replacing with inline SVG or a vanilla icon set.
   - shadcn's CLI.
   - `@tanstack/markdown`'s raw HTML and its heading anchors (you rebuild anchors in a view override).
   - Stable npm releases and mature docs. On the other side, Effect UI's `LLMS.md` and JSDoc are unusually thorough.
   - The `useDeferredValue` preview trick has no direct equivalent. Use a debounced query or parse in `update` [I].
9. **Keep-alive and lazy-page known limits** are documented and mostly irrelevant here. One applies: a lazy page that the server rendered is replaced by its fallback until its chunk loads (`LLMS.md:1354-1362`), so **don't make reader pages lazy** [V].

### Big-bang vs incremental

- **Incremental mounting is possible.** `BrowserHost.mount` takes any element (`README.md:59`), and `BrowserHost.defineElement` publishes a component as a custom element (`html/BrowserHost.ts:781`; `ai-docs/src/10_ui/24_custom-elements.ts`) [V].
- **It costs more than it saves here** [I]:
  - Two runtimes would ship to readers.
  - A React-hosted Effect UI island wouldn't take part in Effect UI's SSR and hydration, which is the point of moving.
  - The two routers would fight over history and scroll.
  - The site is about 7.2k lines of TS, TSX and CSS (`wc -l src/**`) [V].
- **Recommended:** the hybrid in §1. Migrate the **server** incrementally on the live site (HttpApi, `effect/jose`, stored documents, tests, lint), then replace the **front end** in one cutover from a parallel Alchemy stage.

---

## 8. Phased plan

Relative sizes: S < M < L < XL. All sizes are [I].

| # | Phase | Ships on | Size | Status |
| --- | --- | --- | --- | --- |
| 0 | **Pins and spike.** Pin `@effect/ui@9a74c82` and the Alchemy preview tarballs (§1). Spike on the dev stage: one SSR page reading D1 through a lazily imported binding, a prerendered page, a 404, and a `/api` route, all in one Worker. Measure bundle and TTFB. Run `MarkdownParser.parseMarkdown` over every post body | branch / dev stage | S | **Done** (migration log phase 1). Pins in place; every dev post and both local posts parse. Not done: the TTFB spike measurement and the prod parse |
| 1 | **Tooling.** `exactOptionalPropertyTypes`, exact pins and `overrides`, Oxlint pinned to a version `@effect/tsgo` supports with `patch --oxlint`, strict Effect rules, `denyWarnings`, `bun test`, and a CI check job | current site | S–M | **Done** (phase 1). CI job is `.github/workflows/check.yml` |
| 2 | **API to HttpApi.** Public and admin `HttpApi` definitions. Access middleware on `effect/jose`. Error-to-status mapping. Mount under TanStack Start's existing `/api/*` server routes. Move `scripts/posts.ts` to `HttpApiClient`. `HttpApiTest` suites. Delete oRPC | current site | M | **Done** (phase 2), on the branch, not the live site. oRPC deleted with the TanStack UI in phase 3 |
| 3 | **Content model.** Add `doc` and `code` columns, parse and tokenize on save, backfill migration, keep `html` until cutover. Rework any prod post the parser rejects | current site | M | **Done** (phase 2), except the prod backfill. `html` is still written as a rollback net |
| 4 | **Public front end.** Routes, `App` root, book layout and leaf, theme script and toggle, blog index with visited mark, post page with Markdown views (headings, links, Twinkleplop spans, plate), TOC scroll spy and manicule, projects, watching, CV, gallery, head and meta, view transitions, PostHog. Port `styles.css` | branch / dev stage | L | **Done** (phases 3 and 4) |
| 5 | **Admin.** Layout (`server: false`, `Component.lazy`), post list, editor with `Validation`, live preview, save, publish, unpublish and delete Commands with invalidation and optimistic list updates, `Router.blocked`, Ctrl+S, `FileDrop` upload with alt text, menus and alert dialogs from the kit. Play tests for each flow | branch / dev stage | L | **Done** (phase 5) |
| 6 | **Deploy and cutover.** `Cloudflare.Website.EffectUI` (or a custom Worker entry), prerender list, `404-page`, `_redirects` if needed. Access app unchanged. Compare head and status output for every public URL against prod, check Lighthouse, deploy to prod | prod | M | **Not started**: needs prod. Wiring done (`Website.EffectUI`, prerender list, `404-page`); a local build with Alchemy's plugins prerenders. Cutover checklist in the migration log |
| 7 | **Cleanup.** Drop the `html` column, React, TanStack, shadcn and Base UI deps and their lint presets. Update `README.md`, `PRODUCT.md` (the "stored HTML" principle) and `AGENTS.md` (point at Effect's guide). Add a supervillain-style issue doc if any pin remains | prod | S | **Partly done** (phase 6): React, TanStack, oRPC, shadcn, Base UI and their lint presets gone; docs updated; issue 0001 kept. Waits on prod: the `html` column, `src/posts/render.ts` and `@tanstack/markdown` |

Status as of 2026-12-01, end of the branch work. Phase numbers in the Status column refer to `docs/research/effect-ui-migration-log.md`, whose sections are numbered by execution order, not by this table. Nothing is committed or deployed.

Phases 1–3 deliver value and reduce risk even if the UI rewrite is postponed [I].

---

## 9. Open questions

1. **Do the six published posts use raw HTML, footnotes, task lists or reference links?** If so, would you rather rewrite those posts or add an island for the construct (the Markdown parser supports `::Name` islands, `ai-docs/src/10_ui/47_markdown.ts:18-38`)?
2. ~~Will you wait for the `effect` release with `effect/ui`, or pin a snapshot now?~~ **Answered 2026-12-01:** pin the standalone `@effect/ui@9a74c82` line and the Alchemy previews now (§1).
3. **Is the `PRODUCT.md` principle about the outcome or the storage?** If "readers only load stored HTML" can become "readers get a page rendered from a document parsed at save time", the plan above works. If HTML must literally be stored, Effect UI has no way to inject it during SSR (§3), and the post body would need a client-only `Mount` that sets `innerHTML`, which hurts SEO.
4. **Gallery and watching** are routed but hidden. Port them, or drop them for the rewrite?
5. **Should publishing a post trigger a redeploy**, so the blog can be prerendered? Or stay SSR (the recommendation)?
6. **CI deploys:** add a GitHub Actions deploy like supervillain's, or keep deploying by hand with `bun run deploy`?
7. **Supervillain's zero-comments rule:** recommended against here. Confirm.
8. **Icons:** inline SVG for the 10 Phosphor icons, or switch to a vanilla icon package (the launch site uses `lucide`)?
9. **Tests:** `bun test` only (supervillain's choice), or Vitest + `@effect/vitest` for the `ssr` hydration tests that need happy-dom?

---

## 10. Sources

### Clones and repos read

| Label | Path | Commit |
| --- | --- | --- |
| `ui` | `~/Developer/clones/github.com/Effect-TS/ui` (cloned for this note) | `9a74c8278e18ceea2ef0aa153d1b78fb69a8694a` (2026-12-01 12:28 +1300, latest on `origin/main` at time of reading) |
| `effect` | `~/Developer/clones/github.com/Effect-TS/effect` | `f55b719f516f4989116be6a5b6e0d91543eeed6c` (2026-12-02 03:09 UTC) |
| `alchemy` | `~/Developer/clones/github.com/alchemy-run/alchemy` | `9c58f00589c84d7e254e1232872f0c0cf94dfacc` (2026-12-01) |
| `sv` | `~/Developer/projects/supervillain` | `05ddbf7240051a6f4060730e9bb4a11084f6b526` (clean tree) |
| `site` | `~/Developer/projects/oscargabriel-dev` | `b1be8a8b7648a256493d1825cfd55dc41593a43d` plus uncommitted changes to `package.json`, `bun.lock`, `oxlint.config.ts`, `src/db/db.ts`, `src/theme/theme.tsx` and `tools/oxlint/anti-slop/effect/shared/tagged-values.ts` |

Key files read:

- **`ui`:** `README.md`; `LLMS.md` (the file shipped as `AGENTS.md`, per `scripts/copy-ai-docs.mjs`); `packages/ui/src/html/{HtmlServerVite,HtmlServerHttp,HtmlServer,Markdown,MarkdownParser,MarkdownVite,HtmlHead,HtmlSubscription,HtmlImages,Html,BrowserRouter}.ts`; `packages/ui/src/{Router,Command,Component}.ts`; `packages/ui/src/testing/*`, `html/testing/Ssr.ts`; `packages/ui-kit/README.md` and `src/*`; `packages/ui-devtools/README.md`; `examples/launch`, `examples/domains`, `examples/auth`; `ai-docs/src/10_ui/{32_view-transitions,47_markdown}.ts`; `packages/ui/benchmark/bundle-size/README.md`.
- **`effect`:** commit `855acf511`; `.changeset/effect-ui.md`, `.changeset/config.json`; `.github/workflows/snapshot.yml`; `packages/effect/package.json` exports; `packages/effect/src/ui/html/HtmlServerVite.ts`; `packages/effect/src/http-api/*`, `src/rpc/*`, `src/http/HttpRouter.ts`; `packages/platform/cloudflare/README.md` (Durable Object cluster runtime, not needed here); `.agents/skills/port-base-ui-component/SKILL.md`. Also this repo's installed `node_modules/effect/AGENTS.md` (4.1.7) and `node_modules/effect/src/jose/*`.
- **`alchemy`:** `packages/cloudflare/src/Website/EffectUI.ts`; `packages/frontend-frameworks/src/effect-ui/{cloudflare,EffectUI}.ts`; `packages/integration-tests/test/Cloudflare/Website/effect-ui-env/src/entry.server.ts`; `git tag --contains 7efd4297a0` (no tag).
- **`sv`:** `AGENTS.md`; `package.json`; `tsconfig.base.json`; `oxlint.config.ts`; `docs/adr/0009`, `0010`, `0014`; `docs/issues/0006`; `packages/site/{package.json,alchemy.run.ts,vite.config.ts,index.html,tsconfig.json,bunfig.toml}`; `packages/site/src/{entry.server,entry,Route,Meta,Prose}.ts`; `packages/site/test/{play,meta}.test.ts`, `preload.ts`, `render.ts`; `.github/workflows/{ci,site-deploy}.yml`; `git log` (`6b305d3` TUI migration, `7506011` site migration from Foldkit, `e6f7540` Cloudflare-hosted revert).
- **`site`:** everything listed in §2.

### npm registry

Queried with `npm view`, no personal data sent:

- `effect` dist-tags: `latest` and `staging` are `4.1.7`. `4.1.7` was published 2026-11-27T10:47Z.
- `@effect/ui`: E404 (never published).
- `@effect/ui-devtools`: `latest` `0.0.0`.
- `@effect/platform-cloudflare`: `latest` `4.1.7`.
- `@alchemy.run/cloudflare`: `latest` `2.0.0-beta.87`, published 2026-11-12T22:26Z.
- **Re-checked 2026-12-02:**
  - `effect`, `@effect/sql-d1`, `@effect/platform-node` and `@effect/vitest` have `latest` `4.2.0`, and `@effect/ui-devtools` has `latest` `4.2.0` (peers `effect ^4.2.0`).
  - `@effect/ui` and `@effect/ui-kit` are still E404.
  - `alchemy` and `@alchemy.run/*` have `latest` `2.0.0-beta.87`, whose `@alchemy.run/frontend-frameworks` has no `effect-ui` target.
  - `pkg.alchemy.run/<name>/branch:main` still resolves to the tarballs pinned on 2026-12-01.

### URLs

- Launch article: https://ui.effect.website/article.md, read from the local copy `/tmp/claude-1000/-home-oscargabriel-Developer-projects-oscargabriel-dev/a130b5ad-6336-41f8-97dd-a6bf8200eaac/scratchpad/effect-ui-article/article.md`. Claims checked against source:
  - **Confirmed:** zero third-party runtime dependencies (line 13; `packages/ui/package.json` and `ui-kit/package.json` have no `dependencies`); 55 kit modules (line 415; 55 files in `ui-kit/src`); the bundle and benchmark table (line 649; `Results.ts`); `HtmlServerVite` SSR, prerender and production handler (line 660).
  - **Out of date:** "Effect UI lives in its own repository while the APIs settle… we plan to move it into the main Effect monorepo" (line 683), and "Open issues and PRs in Effect-TS/ui" (line 681). The move happened on 2026-12-01. The install instructions (lines 665-673) point at the now-dormant `Effect-TS/ui` snapshots.
- Release post, read 2026-12-02: https://effect.website/blog/effect-ui ("Effect UI: Bringing Effect to the Frontend", Devin Jameson, last updated 2026-11-27).
  - What it says: Effect 4.2 includes Effect UI. The core library, HTML renderer and headless kit are all in the `effect` package (`npm install effect@^4.2.0`), and "their APIs are still experimental". Issues go to `Effect-TS/effect`.
  - Checked against `effect@4.2.0` on npm: `exports` has `./ui`, `./ui/html`, `./ui/kit` and `./ui/testing`; the guide ships as `ai-docs/src/90_ui/`.
- Snapshot index referenced by the README: https://pkg.pr.new/~/Effect-TS/ui (not fetched).
- Foldkit naming guide referenced by `LLMS.md:174`: https://foldkit.dev/best-practices/messages (not fetched).
