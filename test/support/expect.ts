import { expect } from "bun:test";

// Asserts that `value` is a `type`, and hands it back as one. It takes any
// value: telling what it is is the point.
export function expectInstance<T>(
	// oxlint-disable-next-line anti-slop/no-unknown-parameters
	value: unknown,
	type: abstract new (...args: never[]) => T
): T {
	expect(value).toBeInstanceOf(type);

	if (!(value instanceof type)) {
		throw new TypeError(`Expected an instance of ${type.name}`);
	}

	return value;
}
