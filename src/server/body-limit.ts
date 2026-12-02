// Caps admin request bodies at MAX_BODY_BYTES, as the oRPC handler's
// RequestLimitHandlerPlugin did.
import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Layer from "effect/Layer";

import { UploadTooLarge } from "@/domain/media";
import { MAX_BODY_BYTES } from "@/media/limits";

// A declared `Content-Length` over the cap is refused with 413 before the body
// is read. A chunked body has no length to check: reading it stops at the cap,
// and a JSON body that runs over ends the request with a 500 (HttpApiBuilder
// reads JSON bodies as a defect when they fail), a multipart one with 413.
export class AdminBodyLimit extends HttpApiMiddleware.Service<AdminBodyLimit>()(
	"app/server/AdminBodyLimit",
	{ error: UploadTooLarge }
) {
	static readonly layer = Layer.succeed(
		AdminBodyLimit,
		AdminBodyLimit.of((httpEffect) =>
			Effect.gen(function* () {
				const request = yield* HttpServerRequest.HttpServerRequest;
				const declared = Number(request.headers["content-length"] ?? "0");

				if (declared > MAX_BODY_BYTES) {
					return yield* new UploadTooLarge({ maxBytes: MAX_BODY_BYTES });
				}

				return yield* httpEffect.pipe(
					Effect.provideService(
						HttpIncomingMessage.MaxBodySize,
						ByteSize.bytes(MAX_BODY_BYTES)
					)
				);
			})
		)
	);
}
