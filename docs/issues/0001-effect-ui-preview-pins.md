# Issue 0001: Effect UI and Alchemy Preview Pins

## Status

**Closed (2026-12-03).**

- **Effect UI side: done (2026-12-02).** Effect 4.2.0 (npm `latest`, 2026-11-27) ships Effect UI inside the `effect` package (`effect/ui`, `effect/ui/html`, `effect/ui/kit`), announced at https://effect.website/blog/effect-ui. The `pkg.pr.new` pins are gone.
- **Alchemy side: done (2026-12-03).** Alchemy `2.0.0-beta.88` (published to npm on 2026-12-03) ships `Cloudflare.Website.EffectUI` matching `virtual:effect/ui/server` and peers on `effect ~4.2.0`. The `pkg.alchemy.run` preview tarballs and `patches/alchemy-frontend-frameworks-effect-ui.patch` are gone.

Plan: `docs/research/effect-ui-rewrite.md` §1, §4.1 and §5.1. Merged to `main` in PR #5 (`850178a`).

## 1. Effect UI: moved to `effect@4.2.0` (resolved)

What changed on 2026-12-02, following steps 2, 3, 5 and 6 of the exit plan:

- **Imports:** renamed across `src/`, `test/` and `vite.config.ts`.
  - `@effect/ui` → `effect/ui`, `@effect/ui/html` → `effect/ui/html`, `@effect/ui/testing` → `effect/ui/testing`, `@effect/ui-kit` → `effect/ui/kit`
  - `virtual:@effect/ui/document` → `virtual:effect/ui/document`
  - `/// <reference types="effect/ui/html/HtmlServerViteDocument" />`
- **Versions:** `effect`, `@effect/sql-d1`, `@effect/platform-bun`, `@effect/platform-node` and `@effect/ui-devtools` are pinned to exactly `4.2.0` (`@effect/ui-devtools` is on npm now). `@effect/ui` and `@effect/ui-kit` are dropped from `package.json`.
- **One copy of each:** `package.json` `overrides` pins `effect` and the three `@effect/*` runtime packages to `4.2.0`. The Alchemy tarballs pull in their own `@effect/sql-d1@4.1.7` and `@effect/platform-node@4.1.7`, which the language service reports as duplicates (`effect(duplicatePackage)`). Check with `find node_modules -path '*/node_modules/@effect/*/package.json' -not -path 'node_modules/@effect/*'`; it should print nothing.
- **Lint scope:** the `effecttsgo/experimental-api-usage` override in `oxlint.config.ts` is gone. `tsconfig.json` allows `effect/ui` under `allowedUnstableApis` (most of it is `@stability unstable`) and `allowedExperimentalApis` (58 declarations are `@stability experimental`), plus `@effect/ui-devtools`.
- **Agent docs:** the standalone package shipped `node_modules/@effect/ui/AGENTS.md`. Effect 4.2 ships its UI guide as `node_modules/effect/ai-docs/src/90_ui/` (`index.md` and an `LLMS.md` per chapter).

API changes between `9a74c82` and `4.2.0` that touched this app:

- **None at compile time.** `tsc` passed after the rename with no source edits.
- **The Markdown document schema gained `ListItem.checked`** (`Schema.OptionFromNullOr(Schema.Boolean)`), because 4.2 parses GFM task lists (`- [ ]`, `- [x]`). This was the only change in the `Document` schema.
  - A post `doc` stored by the old build has list items without `checked`, so it no longer decodes.
  - `src/posts/posts.ts` `storedContent` now treats a stored document that fails to decode like a missing one: it logs a warning and renders the body. The test is `test/posts/content.test.ts`, "renders from the body when the stored document no longer decodes".
  - `bun run posts rerender` rewrites the stored documents. The dev stage's six posts were re-rendered on 2026-12-02.
  - Production has no stored documents yet: the cutover backfill writes the 4.2 shape.
- **Task lists now parse instead of failing with `UnsupportedMarkdown`.** `test/api/admin.test.ts` used `- [ ] task` as its example of a rejected body; it uses raw HTML now. The default `Markdown.view` renders task items with disabled checkboxes; this app's post views don't style them, and no post uses them.

## 2. Alchemy: moved to `2.0.0-beta.88` on npm (resolved)

Previously, `package.json` pinned the four Alchemy packages (`alchemy`, `@alchemy.run/cloudflare`, `@alchemy.run/frontend-frameworks`, `@alchemy.run/drizzle`) to content-addressed `pkg.alchemy.run` tarballs of `main`, with `patches/alchemy-frontend-frameworks-effect-ui.patch` rewriting `virtual:@effect/ui/server` to `virtual:effect/ui/server` in `dist/effect-ui/cloudflare.js`.

What changed on 2026-12-03:

- **Versions:** all four Alchemy packages moved to exact npm version `2.0.0-beta.88`. `bun.lock` has zero `pkg.alchemy.run` references.
- **Native Effect 4.2 support:** `node_modules/@alchemy.run/frontend-frameworks/dist/effect-ui/cloudflare.js` now defines `const SERVER_ID = "virtual:effect/ui/server"` upstream, and all four packages peer/depend on `effect ~4.2.0`, `@effect/platform-* ~4.2.0`, and `@effect/sql-d1 ~4.2.0`.
- **Patch removed:** deleted `patches/alchemy-frontend-frameworks-effect-ui.patch` and `patchedDependencies` from `package.json`.
- **Overrides trimmed:** dropped `@effect/platform-bun`, `@effect/platform-node`, and `@effect/sql-d1` from `overrides`, keeping `"effect": "4.2.0"`. `find node_modules -path '*/node_modules/@effect/*/package.json' -not -path 'node_modules/@effect/*'` prints nothing.
- **Docs updated:** updated `AGENTS.md`, `README.md`, and `.github/workflows/check.yml`.
- **Verified (2026-12-03):**
  - `bun run check`, `bun run typecheck`, and `bun test` (78 pass, 0 fail) all pass.
  - A full Vite multi-environment build with `makeEffectUICloudflareTarget({ assets: {} }).vitePlugins(...)` exited 0, prerendered `index.html`, `cv.html`, `gallery.html`, and `404.html`, and wrote `dist/server/index.js` exporting `effect_ui_worker_default as default`.

## Exit plan (completed)

1. ~~Wait for an Alchemy build (npm or `main`) that matches `virtual:effect/ui/server` and peers on `effect` 4.2.~~ Done (`2.0.0-beta.88`).
2. ~~Return the four Alchemy packages to exact npm versions.~~ Done.
3. ~~Delete `patches/alchemy-frontend-frameworks-effect-ui.patch` and `patchedDependencies` from `package.json`.~~ Done.
4. ~~Drop the `@effect/sql-d1` and `@effect/platform-*` entries from `overrides` if Alchemy's own ranges then resolve to the same version; keep the `effect` override.~~ Done.
5. ~~Update `AGENTS.md`, `README.md` and the CI comment in `.github/workflows/check.yml`.~~ Done.
6. ~~Close this issue.~~ Done.
