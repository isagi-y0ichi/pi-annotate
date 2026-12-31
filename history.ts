// What the person changed since the page loaded, to take back and do again.

import type { Annotation } from "./contract.ts";

/** One change of one mark: none before is a new one, none after a deletion. */
export type Change = { readonly before: Annotation | undefined; readonly after: Annotation | undefined };
export type History = { readonly past: readonly Change[]; readonly future: readonly Change[] };

export const EMPTY: History = { past: [], future: [] };
const MOST_KEPT = 100;

export function changed(history: History, change: Change): History {
	return { past: [...history.past, change].slice(-MOST_KEPT), future: [] };
}

/** The history a step back, and the change that brings the mark back to how it was. */
export function undone({ past, future }: History): readonly [History, Change] | undefined {
	const last = past.at(-1);
	if (last === undefined) return undefined;
	return [
		{ past: past.slice(0, -1), future: [...future, last] },
		{ before: last.after, after: last.before },
	];
}

export function redone({ past, future }: History): readonly [History, Change] | undefined {
	const last = future.at(-1);
	return last === undefined ? undefined : [{ past: [...past, last], future: future.slice(0, -1) }, last];
}
