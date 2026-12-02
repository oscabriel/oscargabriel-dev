// /ingest/*: a reverse proxy for PostHog on this origin, so the analytics
// requests are first-party and survive most ad blockers. Static assets go to
// the assets host and captured events to ingestion; the client never asks for
// assets (it bundles the SDK), but PostHog's checklist wants both routed. The
// visitor's IP is forwarded because the cookieless visitor hash is built from
// it; without it every visitor would hash to a Cloudflare data centre. Not
// under /admin, so Access leaves it alone.
//
// Only PostHog's capture endpoints (POST) and asset paths (GET, HEAD) are
// relayed; anything else is a 404, so the route can't be used to reach the
// rest of PostHog's API from this origin. Same rules as src/routes/ingest.$.ts.
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpBody from "effect/http/HttpBody";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpMethod from "effect/http/HttpMethod";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";

const API_HOST = "us.i.posthog.com";
const ASSET_HOST = "us-assets.i.posthog.com";

const CAPTURE_PATHS = new Set(["/e/", "/i/v0/e/", "/batch/"]);
const ASSET_PREFIXES = ["/static/", "/array/"];

const PREFIX = "/ingest/";

const DECODED_HEADERS = new Set([
	"content-encoding",
	"content-length",
	"transfer-encoding",
]);

// Checked after the URL parser has resolved any dot segments (including
// percent-encoded ones), so "static/../flags" can't slip past as an asset.
export function upstreamUrl(
	path: string,
	search: string,
	method: string
): URL | undefined {
	const url = new URL(`https://${API_HOST}/${path}${search}`);

	const withSlash = url.pathname.endsWith("/")
		? url.pathname
		: `${url.pathname}/`;

	if (method === "POST" && CAPTURE_PATHS.has(withSlash)) {
		return url;
	}

	const isRead = method === "GET" || method === "HEAD";

	if (
		isRead &&
		ASSET_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))
	) {
		url.host = ASSET_HOST;

		return url;
	}

	return undefined;
}

// Cloudflare's own cf-* headers must not reach another Cloudflare site, or its
// edge answers 403 (error 1000); the visitor's IP goes on as X-Forwarded-For
// instead, which PostHog reads. Cookies and credentials stay on this origin.
export function forwardedHeaders(
	headers: Readonly<Record<string, string | undefined>>
) {
	const forwarded: Record<string, string> = {};

	for (const [name, value] of Object.entries(headers)) {
		const dropped =
			name === "host" ||
			name === "cookie" ||
			name === "authorization" ||
			name.startsWith("cf-");

		if (!dropped && value !== undefined) {
			forwarded[name] = value;
		}
	}

	forwarded["x-forwarded-for"] = headers["cf-connecting-ip"] ?? "";

	return forwarded;
}

const makeIngestRoute = Effect.gen(function* () {
	const client = yield* HttpClient.HttpClient;

	const relay = Effect.fn("relayToPostHog")(function* (
		request: HttpServerRequest.HttpServerRequest
	) {
		const url = new URL(request.url, "http://localhost");

		const target = upstreamUrl(
			url.pathname.slice(PREFIX.length),
			url.search,
			request.method
		);

		const { method } = request;

		if (target === undefined || !HttpMethod.isHttpMethod(method)) {
			return HttpServerResponse.text("Not found", { status: 404 });
		}

		// The body is read in full: a forwarded stream can drop POSTs.
		const hasBody = method !== "GET" && method !== "HEAD";

		const headers = forwardedHeaders(request.headers);
		let upstream = HttpClientRequest.make(method)(target, { headers });

		if (hasBody) {
			const body = yield* request.arrayBuffer.pipe(Effect.orDie);

			upstream = HttpClientRequest.setBody(
				upstream,
				HttpBody.uint8Array(new Uint8Array(body), headers["content-type"])
			);
		}

		const response = yield* client.execute(upstream).pipe(
			// No trace headers: they would only tell PostHog about this Worker.
			Effect.provideService(HttpClient.TracerPropagationEnabled, false),
			Effect.tapError((error) =>
				Effect.logWarning("PostHog unreachable", error)
			)
		);

		const sentOn: Record<string, string> = {};

		// fetch has already decoded the body, so its framing headers no longer
		// describe what is sent on.
		for (const [name, value] of Object.entries(response.headers)) {
			if (!DECODED_HEADERS.has(name)) {
				sentOn[name] = value;
			}
		}

		return HttpServerResponse.stream(response.stream, {
			status: response.status,
			headers: sentOn,
		});
	});

	return HttpRouter.add("*", "/ingest/*", (request) =>
		relay(request).pipe(
			Effect.catchTag("HttpClientError", () =>
				Effect.succeed(HttpServerResponse.text("Bad gateway", { status: 502 }))
			)
		)
	);
});

// The route over any HttpClient (a fake one in tests).
export const IngestRouteFrom = Layer.unwrap(makeIngestRoute);

// The route over fetch.
export const IngestRoute = IngestRouteFrom.pipe(
	Layer.provide(FetchHttpClient.layer)
);
