// What parts of the page drawn far apart share: the overlay, for a chip in a message to go to its mark, and the message
// boxes there are, for a mark to be put into one.

import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import type { Overlay } from "./overlay.ts";
import type { PanelView } from "./panel.tsx";

export type Writer = Pick<ComposerButtonProps, "insert" | "focus"> & { readonly shows: () => boolean };

let overlay: Overlay | undefined;
let writers: readonly Writer[] = [];
const readers = new Set<() => void>();
let view: PanelView | undefined;
const viewers = new Set<() => void>();

/** What the panel shows, for the session's pane: the hold, which lives as long as the page, gives it. */
export const viewNow = () => view;
export function setView(next: PanelView | undefined): void {
	view = next;
	for (const viewer of viewers) viewer();
}
export function onView(viewer: () => void): () => void {
	viewers.add(viewer);
	return () => viewers.delete(viewer);
}

export const overlayNow = () => overlay;
export function setOverlay(next: Overlay | undefined): void {
	overlay = next;
}

export function addWriter(writer: Writer): () => void {
	writers = [...writers, writer];
	for (const reader of readers) reader();
	return () => {
		writers = writers.filter((other) => other !== writer);
		for (const reader of readers) reader();
	};
}

/** Its message box was written in last: the one marks go to. */
export function preferWriter(writer: Writer): void {
	if (writers.at(-1) === writer) return;
	writers = [...writers.filter((other) => other !== writer), writer];
}

export const writerNow = () => writers.findLast((writer) => writer.shows());
export const anyWriter = () => writers.length > 0;

export function onWriters(reader: () => void): () => void {
	readers.add(reader);
	return () => readers.delete(reader);
}
