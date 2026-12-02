// Which posts this reader has opened, kept in their own browser so the
// contents page can mark them with a dagger.
const OPENED_PREFIX = "opened:";

export function markOpened(slug: string) {
	try {
		localStorage.setItem(OPENED_PREFIX + slug, "1");
	} catch {
		// No storage, no mark.
	}
}

export function wasOpened(slug: string): boolean {
	try {
		return localStorage.getItem(OPENED_PREFIX + slug) !== null;
	} catch {
		return false;
	}
}

// Every post this reader has opened, for the contents page to mark at once.
export function openedSlugs(): string[] {
	try {
		const slugs: string[] = [];

		for (let index = 0; index < localStorage.length; index += 1) {
			const key = localStorage.key(index);

			if (key?.startsWith(OPENED_PREFIX) === true) {
				slugs.push(key.slice(OPENED_PREFIX.length));
			}
		}

		return slugs;
	} catch {
		return [];
	}
}
