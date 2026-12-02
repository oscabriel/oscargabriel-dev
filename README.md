# oscargabriel.dev

My personal site: writing, projects, and a CV.

## Stack

- **App:** [Effect UI](https://ui.effect.website) (`effect/ui`, `effect/ui/kit`) on [Effect 4.2](https://effect.website), built with Vite 8. Blog, posts, projects and watching render on the Worker per request; home, CV, gallery and the 404 page are prerendered at build time; the admin is a server-rendered shell whose body loads lazily in the browser.
- **API:** Effect `HttpApi` (`src/api/`), shared by the server, the browser and the `bun run posts` CLI
- **Data:** Cloudflare D1 via Drizzle; R2 for media; KV for cached GitHub stats
- **Infra:** Cloudflare Workers, provisioned with [Alchemy](https://alchemy.run) (`Cloudflare.Website.EffectUI`); Cloudflare Access for the admin, its JWT checked again in the Worker with `effect/jose`
- **Posts:** markdown parsed with Effect UI's Markdown parser and highlighted with [Twinkleplop](https://twinkleplop.pngwn.at) when saved; readers get the stored document
- **UI:** Tailwind v4, EB Garamond and Courier Prime, inline SVG icons
- **Analytics:** [PostHog](https://posthog.com), cookieless, proxied through `/ingest`
- **Tooling:** Bun, TypeScript 7 with the Effect language service, [Ultracite](https://www.ultracite.ai) (Oxlint + Oxfmt) with Effect's lint rules, `bun test`, [Varlock](https://varlock.dev) for env

Alchemy is pinned to a preview build, patched for Effect 4.2's module ids, until a release supports `effect/ui`; see `docs/issues/0001-effect-ui-preview-pins.md`.

## Develop

```sh
bun install
bun run dev        # alchemy dev on the dev stage, local D1, R2 and KV, at http://localhost:3005
bun run check      # format and lint
bun run typecheck
bun test
```

`bun run dev` serves `/admin` with no login. In dev, Effect UI DevTools adds an overlay to every page and an MCP server for agents at `http://127.0.0.1:4774/mcp` (listed in `.mcp.json`).

CI (`.github/workflows/check.yml`) runs the same four checks on every push and pull request. Deploys stay manual: `bun run deploy`.

## Admin

`/admin` sits behind Cloudflare Access (one-time PIN to a single allowed email).

- Write and edit posts in markdown, with a live preview beside the text (the same parser the save uses, so a body it can't read shows the line before you save)
- Save drafts, publish, unpublish and delete
- Upload images to an R2 media library and set a post's header image, with alt text

Posts are CommonMark plus GFM tables, strikethrough and autolinks. The parser refuses raw HTML, footnotes, task lists and reference-style links, and a save that uses one fails with the line it stopped at.

### From the terminal

`bun run posts` pulls posts down as markdown files into `posts/` (gitignored), pushes edits back, and publishes, unpublishes and uploads images. `bun run posts rerender` parses and highlights every stored post again, after a renderer change. Agents use it through the `blog-posts` skill in `.agents/skills/`. Usage is at the top of `scripts/posts.ts`.

It reaches the admin API with an Access service token that the prod deploy creates. After the first deploy, copy `clientId` and `clientSecret` from

```sh
bun x varlock run --inject vars -- alchemy state read oscargabriel-dev/prod/AgentToken
```

into `.env.local` as `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`. Pass `--url=http://127.0.0.1:3005` to work against `bun run dev` instead; it needs no token.

A save carries the version it was based on, in the browser and the terminal alike. If the post changed since then, the save is refused instead of overwriting the other edit.
