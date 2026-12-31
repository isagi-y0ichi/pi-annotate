// The panel's order: what is on this screen first, then every other screen, then what is done.

import type { Annotation } from "./contract.ts";

export type Group = {
	readonly kind: "here" | "elsewhere" | "done";
	/** The screen's title; empty for parts on every page. */
	readonly title: string;
	readonly items: readonly Annotation[];
};

export function groupsOf(all: readonly Annotation[], here: ReadonlySet<string>, query: string): readonly Group[] {
	const wanted = query.trim().toLowerCase();
	const found = all
		.filter(({ n, text, quote, place }) => `@${n} ${text} ${quote} ${place.title}`.toLowerCase().includes(wanted))
		.sort((a, b) => a.n - b.n);
	const open = found.filter(({ done }) => !done);
	const groups: Group[] = [{ kind: "here", title: "", items: open.filter(({ key }) => here.has(key)) }];
	const others = Map.groupBy(
		open.filter(({ key }) => !here.has(key)),
		({ place }) => `${place.scope} ${place.id}`,
	);
	for (const items of others.values()) groups.push({ kind: "elsewhere", title: items[0]!.place.title, items });
	groups.push({ kind: "done", title: "", items: found.filter(({ done }) => done) });
	return groups.filter(({ items }) => items.length > 0);
}

/** The one after or before `current` in the open ones, round the ends; done ones are passed over. */
export function stepFrom(groups: readonly Group[], current: string | undefined, by: 1 | -1): Annotation | undefined {
	const open = groups.filter(({ kind }) => kind !== "done").flatMap(({ items }) => items);
	if (open.length === 0) return undefined;
	const at = open.findIndex(({ key }) => key === current);
	return open[at < 0 ? (by > 0 ? 0 : open.length - 1) : (at + by + open.length) % open.length];
}

/** Rows on a page of the panel, and marks put into a message at once: an agent reads the first 20 mentions of one. */
export const PAGE = 20;

/** Page `wanted` (from 0) of the groups' rows, or the last one there is. A group cut by a page goes on on the next. */
export function pageOf(groups: readonly Group[], wanted: number) {
	const count = groups.reduce((sum, { items }) => sum + items.length, 0);
	const pages = Math.max(1, Math.ceil(count / PAGE));
	const page = Math.min(Math.max(0, wanted), pages - 1);
	const [from, to] = [page * PAGE, Math.min(count, (page + 1) * PAGE)];
	const shown: Group[] = [];
	let start = 0;
	for (const group of groups) {
		const items = group.items.slice(Math.max(0, from - start), Math.max(0, to - start));
		if (items.length > 0) shown.push({ ...group, items });
		start += group.items.length;
	}
	return { page, pages, from, to, count, groups: shown };
}
