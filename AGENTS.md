Use `PRODUCT.md` for product decisions and `DESIGN.md` for visual changes. Read `node_modules/effect/AGENTS.md` for Effect and the relevant chapter under `node_modules/effect/ai-docs/src/90_ui/` for UI. Import UI from `effect/ui`. Declare view helpers with `function` even where the guide uses arrows.

- Prerendering imports the server in Node. Access `cloudflare:workers` through `WorkerEnv` or `loadWorkerEnv()` in `src/env.ts` and keep server, database and env imports out of the client bundle.
- Build D1, R2 and KV services per request in `src/server/request-services.ts`. Provide layers only at entry points.
- Keep DOM reads, listeners and observers in a `Mount` using the element's `ownerDocument`.
- Cover each new page in `test/head.test.ts` and `test/ui/ssr.test.ts`. Run `bun run fix` before committing.
