// The kit asks for a handler per event of its components. An event the app
// has no use for, such as a menu's highlight moving, answers with this and
// sends nothing.
export function sendNothing(): undefined {
	// oxlint-disable-next-line unicorn/no-useless-undefined -- the kit reads `undefined` as "no message"
	return undefined;
}
