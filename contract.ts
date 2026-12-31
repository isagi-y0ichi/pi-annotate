// An annotation, the person's annotations, and an annotation as a mention in a message.

import {
	arr,
	bool,
	type JsonValue,
	method,
	nullable,
	num,
	obj,
	oneOf,
	PersonId,
	Server,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { defineMentionType } from "@earendil-works/pi-roam/v1/mentions";
import { annotationsPlugin } from "./plugin.ts";

export const TEXT_MAX = 500;
export const QUOTE_MAX = 2000;
/** Annotations one person may keep. */
export const MOST = 300;
/** Points a stroke keeps, two numbers each. */
export const POINTS_MAX = 120;

export const COLORS = ["red", "orange", "green", "blue", "violet"] as const;
export type Color = (typeof COLORS)[number];

const Key = str({ max: 64 });

/**
 * Where a mark belongs. `app`: on parts every page has (the sidebar, the title bar), shown on all. `modal`: in a screen
 * over the page (the settings), whatever is under it. `page`: on one page.
 */
export const Place = obj({
	scope: oneOf("app", "modal", "page"),
	/** What tells this place from others: the page's path, or the modal route with its section. */
	id: str({ max: 1000 }),
	/** The whole address it was made at, to go back to. */
	address: str({ max: 2000 }),
	/** The innermost workspace of the address, so that marks go with a deleted session. */
	workspace: str({ max: 200 }),
	title: str({ max: 200 }),
});
export type Place = Static<typeof Place>;

/** The element a mark sticks to: a selector, and the start of its text to know it again. */
export const Anchor = obj({ path: str({ max: 2000 }), tag: str({ max: 60 }), text: str({ max: 80 }) });
export type Anchor = Static<typeof Anchor>;

export const Annotation = obj({
	key: Key,
	/** What people type after `@`. 0 until the server gives one. */
	n: num(),
	kind: oneOf("lasso", "rect"),
	text: str({ max: TEXT_MAX }),
	color: oneOf(...COLORS),
	done: bool(),
	place: Place,
	anchor: Anchor,
	/** The mark's box from the anchor's top left, and the anchor's size then. */
	box: obj({ x: num(), y: num(), w: num(), h: num(), anchorW: num(), anchorH: num() }),
	/** Where the person put the words, from the box's top left; none: beside the mark, where there is room. */
	label: nullable(obj({ x: num(), y: num() })),
	/** The lasso as x, y, x, y… from 0 to 1 of the box; none for a rectangle. */
	points: arr(num()),
	/** The text inside the mark. */
	quote: str({ max: QUOTE_MAX }),
	/** What was marked, for the agent: the element in words, and names to look it up by in code. */
	element: str({ max: 600 }),
	hooks: str({ max: 600 }),
});
export type Annotation = Static<typeof Annotation>;

/** The signed-in person's annotations. Nobody else reads them, the agent included. */
export const Annotations = annotationsPlugin.remote("mine", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ person: PersonId }),
	state: { annotations: arr(Annotation) },
	methods: { put: method(Annotation), remove: method(obj({ key: Key })) },
});

const Subject = obj({
	key: Key,
	n: num(),
	kind: oneOf("lasso", "rect"),
	text: str({ max: TEXT_MAX }),
	color: oneOf(...COLORS),
	where: str({ max: 200 }),
	scope: oneOf("app", "modal", "page"),
	address: str({ max: 2000 }),
	quote: str({ max: QUOTE_MAX }),
	element: str({ max: 600 }),
	hooks: str({ max: 600 }),
	selector: str({ max: 2000 }),
	size: str({ max: 40 }),
});
export type AnnotationSubject = Static<typeof Subject>;

/** An annotation in a message, as it was then: the agent needs no access to the registry. */
export const AnnotationMention = defineMentionType<AnnotationSubject & JsonValue>(
	annotationsPlugin.id("annotation"),
	Subject,
);

export function subjectOf(annotation: Annotation): AnnotationSubject {
	const { key, n, kind, text, color, place, quote, element, hooks, anchor, box } = annotation;
	return {
		key,
		n,
		kind,
		text,
		color,
		where: place.title,
		scope: place.scope,
		address: place.address,
		quote,
		element,
		hooks,
		selector: anchor.path,
		size: `${Math.round(box.w)}×${Math.round(box.h)}`,
	};
}
