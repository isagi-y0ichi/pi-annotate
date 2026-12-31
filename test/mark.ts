// One annotation, for the tests.

import type { Annotation } from "../contract.ts";

export const MARK: Annotation = {
	key: "k1",
	n: 1,
	kind: "lasso",
	text: "Make this tighter",
	color: "red",
	done: false,
	place: { scope: "page", id: "/w/pi/a/s1", address: "/w/pi/a/s1?app=x", workspace: "s1", title: "Consumer lag" },
	anchor: { path: 'div[data-row-key="1"]', tag: "div", text: "Hello" },
	box: { x: 0, y: 0, w: 10, h: 10, anchorW: 10, anchorH: 10 },
	label: null,
	points: [0, 0, 1, 0, 1, 1],
	quote: "Hello there",
	element: "<div>",
	hooks: "data-row-key",
};
