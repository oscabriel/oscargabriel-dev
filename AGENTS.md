# oscargabriel.dev

A personal site on Effect v4 and Effect UI, deployed to Cloudflare Workers with Alchemy. `README.md` has the stack and commands, `PRODUCT.md` the product intent, `DESIGN.md` the visual system.

## Read before writing code

- **Effect UI:** it ships inside `effect` (4.2+). The guide is `node_modules/effect/ai-docs/src/90_ui/`: `index.md`, then each chapter's `LLMS.md` (components, queries, Commands, the router, SSR and hydration, Markdown, testing). The kit is chapter `11_kit/`; its source is `node_modules/effect/dist/ui/kit/`.
- **Effect:** `node_modules/effect/AGENTS.md` covers services, layers, Schema, errors, `HttpApi` and the rest of the library.
- **Imports:** `effect/ui`, `effect/ui/html` and `effect/ui/kit`. There is no `@effect/ui` package any more; only the DevTools are separate (`@effect/ui-devtools`).
- **Pins:** `effect`, the `@effect/*` packages and `@effect/ui-devtools` are exactly `4.2.0`, kept to one copy by `overrides`. Alchemy is a preview build with a patch in `patches/` (`docs/issues/0001-effect-ui-preview-pins.md`); don't move either without reading that issue.

## Where things live

- `src/entry.server.ts` and `src/entry.client.ts`: the Worker's routes and prerender list, and hydration. `src/routes.ts` lists every URL; `src/app.ts` is the root component.
- `src/pages/`: one component per page. `src/components/`: shared view functions and the styled kit wrappers. `src/admin/`: the editor, loaded lazily and never on the server.
- `src/api/` (HttpApi definitions), `src/server/` (handlers, Access, page rendering), `src/domain/` (Schemas shared with the browser), `src/queries/` (Query services).
- `src/posts/content.ts` parses and highlights a post when it is saved; `src/components/post-body.ts` draws the stored result.
- `test/`: `bun test`. Server tests run the real routes over fakes in `test/support/`; UI tests use Effect UI's Play and `ssr` harnesses.

## Rules that bite

- Never import `cloudflare:workers` at the top of a module: the build imports the server in Node to prerender. Use `WorkerEnv` or `loadWorkerEnv()` from `src/env.ts`.
- Build D1, R2 and KV services per request (`src/server/request-services.ts`); provide layers at the entry points only (`effecttsgo/strict-effect-provide`).
- DOM reads, listeners and observers go in a `Mount`, reached through the element's `ownerDocument`, so tests stay DOM-free.
- View helpers are `function` declarations (`func-style`), not the `const View = (h) => …` arrows in Effect UI's guide.
- Server-only modules (`src/server`, `src/db`, `src/env.ts`, Drizzle) must not reach the client bundle; the build fails if they do.
- New pages get head assertions in `test/head.test.ts` and a row in `test/ui/ssr.test.ts`.
- Comments are welcome where the why isn't obvious.

---

# Ultracite Code Standards

This project uses **Ultracite**, a zero-config preset that enforces strict code quality standards through automated formatting and linting.

## Quick Reference

- **Format code**: `bun x ultracite fix`
- **Check for issues**: `bun x ultracite check`
- **Diagnose setup**: `bun x ultracite doctor`

Oxlint + Oxfmt (the underlying engine) provides robust linting and formatting. Most issues are automatically fixable.

---

## Core Principles

Write code that is **accessible, performant, type-safe, and maintainable**. Focus on clarity and explicit intent over brevity.

### Type Safety & Explicitness

- Use explicit types for function parameters and return values when they enhance clarity
- Prefer `unknown` over `any` when the type is genuinely unknown
- Use const assertions (`as const`) for immutable values and literal types
- Leverage TypeScript's type narrowing instead of type assertions
- Use meaningful variable names instead of magic numbers - extract constants with descriptive names

### Modern JavaScript/TypeScript

- Use arrow functions for callbacks and short functions
- Prefer `for...of` loops over `.forEach()` and indexed `for` loops
- Use optional chaining (`?.`) and nullish coalescing (`??`) for safer property access
- Prefer template literals over string concatenation
- Use destructuring for object and array assignments
- Use `const` by default, `let` only when reassignment is needed, never `var`

### Async & Promises

- Always `await` promises in async functions - don't forget to use the return value
- Use `async/await` syntax instead of promise chains for better readability
- Handle errors appropriately in async code with try-catch blocks
- Don't use async functions as Promise executors

### React & JSX

- Use function components over class components
- Call hooks at the top level only, never conditionally
- Specify all dependencies in hook dependency arrays correctly
- Use the `key` prop for elements in iterables (prefer unique IDs over array indices)
- Nest children between opening and closing tags instead of passing as props
- Don't define components inside other components
- Use semantic HTML and ARIA attributes for accessibility:
  - Provide meaningful alt text for images
  - Use proper heading hierarchy
  - Add labels for form inputs
  - Include keyboard event handlers alongside mouse events
  - Use semantic elements (`<button>`, `<nav>`, etc.) instead of divs with roles

### Error Handling & Debugging

- Remove `console.log`, `debugger`, and `alert` statements from production code
- Throw `Error` objects with descriptive messages, not strings or other values
- Use `try-catch` blocks meaningfully - don't catch errors just to rethrow them
- Prefer early returns over nested conditionals for error cases

### Code Organization

- Keep functions focused and under reasonable cognitive complexity limits
- Extract complex conditions into well-named boolean variables
- Use early returns to reduce nesting
- Prefer simple conditionals over nested ternary operators
- Group related code together and separate concerns

### Security

- Add `rel="noopener"` when using `target="_blank"` on links
- Avoid `dangerouslySetInnerHTML` unless absolutely necessary
- Don't use `eval()` or assign directly to `document.cookie`
- Validate and sanitize user input

### Performance

- Avoid spread syntax in accumulators within loops
- Use top-level regex literals instead of creating them in loops
- Prefer specific imports over namespace imports
- Avoid barrel files (index files that re-export everything)
- Use proper image components (e.g., Next.js `<Image>`) over `<img>` tags

### Framework-Specific Guidance

**Next.js:**

- Use Next.js `<Image>` component for images
- Use `next/head` or App Router metadata API for head elements
- Use Server Components for async data fetching instead of async Client Components

**React 19+:**

- Use ref as a prop instead of `React.forwardRef`

**Solid/Svelte/Vue/Qwik:**

- Use `class` and `for` attributes (not `className` or `htmlFor`)

---

## Testing

- Write assertions inside `it()` or `test()` blocks
- Avoid done callbacks in async tests - use async/await instead
- Don't use `.only` or `.skip` in committed code
- Keep test suites reasonably flat - avoid excessive `describe` nesting

## When Oxlint + Oxfmt Can't Help

Oxlint + Oxfmt's linter will catch most issues automatically. Focus your attention on:

1. **Business logic correctness** - Oxlint + Oxfmt can't validate your algorithms
2. **Meaningful naming** - Use descriptive names for functions, variables, and types
3. **Architecture decisions** - Component structure, data flow, and API design
4. **Edge cases** - Handle boundary conditions and error states
5. **User experience** - Accessibility, performance, and usability considerations
6. **Documentation** - Add comments for complex logic, but prefer self-documenting code

---

Most formatting and common issues are automatically fixed by Oxlint + Oxfmt. Run `bun x ultracite fix` before committing to ensure compliance.
