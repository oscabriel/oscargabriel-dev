# Issue 0001: Effect UI and Alchemy Preview Pins

## Status

**Half closed (2026-12-02).**

- **Effect UI side: done.** Effect 4.2.0 (npm `latest`, 2026-11-27) ships Effect UI inside the `effect` package (`effect/ui`, `effect/ui/html`, `effect/ui/kit`), announced at https://effect.website/blog/effect-ui. The `pkg.pr.new` pins are gone.
- **Alchemy side: still open.** Alchemy is still pinned to `pkg.alchemy.run` preview tarballs, now with a one-line patch (§2).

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

## 2. Alchemy is pinned to `pkg.alchemy.run` preview tarballs of `main`, plus a patch

`package.json` pins the four Alchemy packages to the content-addressed tarballs that `https://pkg.alchemy.run/<name>/branch:main` resolved to on 2026-12-01. It still resolved to the same tarballs on 2026-12-02. All four report version `2.0.0-beta.87`.

| Package | Tarball |
| --- | --- |
| `alchemy` | `https://pkg.alchemy.run/alchemy/-/33bcca1d3025de4d85c0d4a9b6ba9e9132b73e159baa14ed51a4f9a704fe5b54.tgz` |
| `@alchemy.run/cloudflare` | `https://pkg.alchemy.run/@alchemy.run/cloudflare/-/ade1fe4c7bd6375f7032dd8cb3a4d56032bc4a43c7908fb3e1f2cbf9ff990811.tgz` |
| `@alchemy.run/frontend-frameworks` | `https://pkg.alchemy.run/@alchemy.run/frontend-frameworks/-/a17ad264edfafde8e5a5022e1a209cde1da2f481720a4552fdfed7c194dffc17.tgz` |
| `@alchemy.run/drizzle` | `https://pkg.alchemy.run/@alchemy.run/drizzle/-/b3d2cd6640669667870ad02fd2cf0a3884a9ec9937e881ed8208c70c32cb7def.tgz` |

- **Why still pinned:**
  - `Cloudflare.Website.EffectUI` landed on Alchemy `main` on 2026-11-27 (commit `7efd4297a0`). The latest npm release, `2.0.0-beta.87` (2026-11-12), has no `effect-ui` target in `@alchemy.run/frontend-frameworks`.
  - On 2026-12-02, Alchemy `main` (`9c58f00`) still peers on `effect` 4.1.x (commit `8ccd5f276`, "peer effect on 4.1.x").
- **The patch:** `patches/alchemy-frontend-frameworks-effect-ui.patch`, applied by Bun's `patchedDependencies`.
  - Alchemy's Worker wiring (`dist/effect-ui/cloudflare.js`) matches only `virtual:@effect/ui/server`, and returns early on anything else.
  - Effect 4.2's `HtmlServerVite` builds `virtual:effect/ui/server`. Unpatched, the deploy would silently skip the Worker wrapper.
  - The patch changes that one string (and two comments). Effect 4.2's plugin is still named `effect-ui-html-server`, which is the other name Alchemy matches.
- **Peer warning:** the tarballs peer on `effect ~4.1.7`, which `4.2.0` doesn't satisfy. Bun installs anyway, and the overrides keep a single copy. Alchemy's own Effect code ran under 4.2 in `alchemy dev` (plan, local D1/R2/KV and the Worker) on 2026-12-02.
- **Verified 2026-12-02 (local only, nothing deployed):**
  - A `vite build` with `makeEffectUICloudflareTarget({ assets: {} }).vitePlugins(...)` (the plugin chain `Website.EffectUI` builds with) exited 0. It prerendered `index`, `cv`, `gallery` and `404`, and wrote `dist/server/index.js` ending in `export { effect_ui_worker_default as default, … }`, which shows the patched wrapper ran.
  - `alchemy dev` served every page, all six dev posts and the admin editor, checked in a browser.
- **Pin the resolved URL, not `branch:main`:** `branch:main` moves with every push, and short-SHA tags returned 404. The `/-/<sha256>.tgz` URLs are immutable.
- **Risk:**
  - `pkg.alchemy.run` is a second registry that installs must reach.
  - Preview builds can change behaviour between pushes, so moving the pin is a deliberate upgrade.
  - The patch is keyed to the exact tarball URL, so a new pin needs a new patch, or none once Alchemy matches `virtual:effect/ui/server` itself.

## Exit plan (what remains)

1. Wait for an Alchemy build (npm or `main`) that matches `virtual:effect/ui/server` and peers on `effect` 4.2. Check `grep -n SERVER_ID node_modules/@alchemy.run/frontend-frameworks/dist/effect-ui/cloudflare.js` after upgrading.
2. Return the four Alchemy packages to exact npm versions, or to that `main` build's resolved tarballs.
3. Delete `patches/alchemy-frontend-frameworks-effect-ui.patch` and `patchedDependencies` from `package.json`.
4. Drop the `@effect/sql-d1` and `@effect/platform-*` entries from `overrides` if Alchemy's own ranges then resolve to the same version; keep the `effect` override.
5. Update `AGENTS.md`, `README.md` and the CI comment in `.github/workflows/check.yml`.
6. Close this issue.
