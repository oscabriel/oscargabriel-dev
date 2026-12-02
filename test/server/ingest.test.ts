import { describe, expect, test } from "bun:test";

import * as Effect from "effect/Effect";

import { withHarness } from "../support/server";

function posthog() {
	return new Response('{"status":1}', {
		status: 200,
		headers: { "content-type": "application/json" },
	});
}

describe("/ingest/*", () => {
	test("relays captured events to PostHog without this origin's credentials", async () => {
		const result = await withHarness(
			({ fetch, posthogRequests }) =>
				Effect.gen(function* () {
					const response = yield* Effect.promise(
						async () =>
							await fetch("/ingest/e/?compression=none", {
								method: "POST",
								headers: {
									"content-type": "application/json",
									cookie: "session=secret",
									authorization: "Bearer secret",
									"cf-connecting-ip": "203.0.113.7",
									"cf-ray": "abc",
								},
								body: '{"event":"pageview"}',
							})
					);

					return {
						status: response.status,
						body: yield* Effect.promise(async () => await response.text()),
						upstream: posthogRequests.map((request) => ({
							url: request.url,
							method: request.method,
							headers: request.headers,
						})),
					};
				}),
			{ posthog }
		);

		expect(result.status).toBe(200);
		expect(result.body).toBe('{"status":1}');
		expect(result.upstream).toHaveLength(1);

		const [upstream] = result.upstream;

		expect(upstream?.url).toBe("https://us.i.posthog.com/e/");
		expect(upstream?.method).toBe("POST");
		expect(upstream?.headers).toMatchObject({
			"content-type": "application/json",
			"x-forwarded-for": "203.0.113.7",
		});
		expect(Object.keys(upstream?.headers ?? {})).not.toContainAnyValues([
			"cookie",
			"authorization",
			"cf-connecting-ip",
			"cf-ray",
		]);
	});

	test("sends asset reads to the assets host", async () => {
		const urls = await withHarness(
			({ fetch, posthogRequests }) =>
				Effect.gen(function* () {
					yield* Effect.promise(
						async () => await fetch("/ingest/static/array.js")
					);

					return posthogRequests.map((request) => request.url);
				}),
			{ posthog }
		);

		expect(urls).toEqual(["https://us-assets.i.posthog.com/static/array.js"]);
	});

	test("answers 404 for anything outside the allowlist", async () => {
		const result = await withHarness(
			({ fetch, posthogRequests }) =>
				Effect.gen(function* () {
					const statuses = [];

					for (const [path, method] of [
						["/ingest/e/", "GET"],
						["/ingest/decide/", "POST"],
						["/ingest/static/../decide", "GET"],
						["/ingest/static/%2e%2e/api/projects", "GET"],
						["/ingest/static/x.js", "POST"],
					] as const) {
						const response = yield* Effect.promise(
							async () => await fetch(path, { method })
						);

						statuses.push(response.status);
					}

					return { statuses, upstream: posthogRequests.length };
				}),
			{ posthog }
		);

		expect(result.statuses).toEqual([404, 404, 404, 404, 404]);
		expect(result.upstream).toBe(0);
	});
});
