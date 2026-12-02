import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

// The image file chosen for upload but not sent yet. A `File` can't live in
// a Model (it doesn't encode for history or the page state), so the header
// image field keeps it here and its Model keeps only the local preview URL.
// The URL is released when another file replaces it and when the field
// unmounts.
export class PickedImage extends Context.Service<
	PickedImage,
	{
		// Holds `file` in place of the last one and returns a URL to preview it.
		readonly hold: (file: File) => Effect.Effect<string>;
		// The held file, if one is.
		readonly current: Effect.Effect<File | undefined>;
		// Lets go of the held file, as after it uploaded.
		readonly release: Effect.Effect<void>;
	}
>()("app/PickedImage") {
	static readonly layer = Layer.effect(
		this,
		Effect.gen(function* () {
			let held: { readonly file: File; readonly url: string } | undefined;

			function releaseHeld() {
				if (held !== undefined) {
					URL.revokeObjectURL(held.url);
					held = undefined;
				}
			}

			yield* Effect.addFinalizer(() => Effect.sync(releaseHeld));

			return PickedImage.of({
				hold: (file) =>
					Effect.sync(() => {
						releaseHeld();
						const url = URL.createObjectURL(file);
						held = { file, url };

						return url;
					}),
				current: Effect.sync(() => held?.file),
				release: Effect.sync(releaseHeld),
			});
		})
	);
}
