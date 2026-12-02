import { DevToolsVite } from "@effect/ui-devtools/node";
import tailwindcss from "@tailwindcss/vite";
import { plugin as htmlServer } from "effect/ui/html/HtmlServerVite";
import type { Plugin } from "vite";
import { defineConfig, loadEnv } from "vite";

import { THEME_SCRIPT } from "./src/theme/theme-script.ts";

const HTTPS_PORT = 443;

// Where Alchemy's Website.EffectUI expects the two builds: the client's
// assets (prerendered pages included) and the Worker's server entry, side by
// side under dist/.
const CLIENT_OUT_DIR = "dist/client";
const SERVER_OUT_DIR = "dist/server";

// Inlines the theme script at the top of <head>, so the page is drawn in the
// reader's theme from its first paint. One source for the script: the
// toggle reads the same storage key and query (src/theme/theme-script.ts).
function themeScript(): Plugin {
	return {
		name: "oscargabriel-theme-script",
		transformIndexHtml: () => [
			{ tag: "script", children: THEME_SCRIPT, injectTo: "head-prepend" },
		],
	};
}

// Server-only code must never reach the browser: Drizzle and D1, the
// Worker's bindings, and everything under src/server and src/db. A client
// chunk that holds any of them fails the build, naming the modules.
const SERVER_ONLY = [
	"/node_modules/drizzle-orm/",
	"/node_modules/@effect/sql-d1/",
	"/src/server/",
	"/src/db/",
	"/src/env.ts",
];

function serverOnlyGuard(): Plugin {
	return {
		name: "oscargabriel-server-only-guard",
		apply: "build",
		generateBundle(_options, bundle) {
			if (this.environment.name !== "client") {
				return;
			}

			const leaked = Object.values(bundle).flatMap((output) =>
				output.type === "chunk"
					? output.moduleIds.filter((id) =>
							SERVER_ONLY.some((part) => id.includes(part))
						)
					: []
			);

			if (leaked.length > 0) {
				this.error(
					`The client bundle holds server-only modules: ${leaked.join(", ")}.`
				);
			}
		},
	};
}

const config = defineConfig(({ command, mode }) => {
	// Set in gitignored .env.local when the dev server sits behind a reverse proxy.
	const caddyDevHost = loadEnv(mode, process.cwd(), "").CADDY_DEV_HOST;

	return {
		resolve: { tsconfigPaths: true },
		build: { outDir: CLIENT_OUT_DIR },
		// A warm dep cache hangs `alchemy dev`: client modules are transformed
		// before the dep optimizer initialises, it then finds the hash unchanged
		// and skips, and requests for /node_modules/.vite/deps never resolve.
		// Re-optimising on every dev start avoids that path. Dev only.
		optimizeDeps: { force: command === "serve" },
		plugins: [
			themeScript(),
			tailwindcss(),
			htmlServer({
				entry: "/src/entry.server.ts",
				origin: "https://oscargabriel.dev",
				serverOutDir: SERVER_OUT_DIR,
			}),
			// The overlay and the MCP server (http://127.0.0.1:4774/mcp) exist in
			// `vite dev` only; the plugin adds nothing to a build.
			command === "serve" ? DevToolsVite.plugin() : null,
			serverOnlyGuard(),
		],
		server: caddyDevHost
			? {
					allowedHosts: ["localhost", "127.0.0.1", caddyDevHost],
					hmr: {
						host: caddyDevHost,
						protocol: "wss",
						clientPort: HTTPS_PORT,
					},
				}
			: {},
	};
});

export default config;
