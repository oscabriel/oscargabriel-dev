// An in-memory R2 bucket: put, and get with an If-None-Match precondition.
// R2 answers with promises; this map answers at once.
/* oxlint-disable require-await */
interface Stored {
	readonly bytes: Uint8Array<ArrayBuffer>;
	readonly contentType: string | undefined;
	readonly etag: string;
}

function objectFor(key: string, stored: Stored, withBody: boolean) {
	const object = {
		key,
		size: stored.bytes.byteLength,
		etag: stored.etag,
		httpEtag: `"${stored.etag}"`,
		httpMetadata:
			stored.contentType === undefined
				? {}
				: { contentType: stored.contentType },
		writeHttpMetadata(headers: Headers) {
			if (stored.contentType !== undefined) {
				headers.set("content-type", stored.contentType);
			}
		},
	};

	return withBody
		? { ...object, body: new Blob([stored.bytes]).stream() }
		: object;
}

export class MemoryR2 {
	readonly objects = new Map<string, Stored>();
	#next = 0;

	async put(
		key: string,
		value: Uint8Array,
		options?: { readonly httpMetadata?: { readonly contentType?: string } }
	) {
		this.#next += 1;
		this.objects.set(key, {
			bytes: new Uint8Array(value),
			contentType: options?.httpMetadata?.contentType,
			etag: `etag-${this.#next}`,
		});

		return null;
	}

	async get(key: string, options?: { readonly onlyIf?: Headers }) {
		const stored = this.objects.get(key);

		if (stored === undefined) {
			return null;
		}

		const ifNoneMatch = options?.onlyIf?.get("if-none-match");
		const notModified = ifNoneMatch === `"${stored.etag}"`;

		return objectFor(key, stored, !notModified);
	}
}

// A KV namespace that holds nothing: every read misses, writes are dropped.
export const emptyKv = {
	get: async () => null,
	put: async () => null,
};
