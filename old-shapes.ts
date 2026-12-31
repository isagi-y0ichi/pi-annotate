// Stored shapes of earlier versions, never changed: a store may still hold them.

import { arr, bool, num, obj, oneOf, type Static, str } from "@earendil-works/pi-roam/v1";
import { Anchor, COLORS, Place, QUOTE_MAX, TEXT_MAX } from "./contract.ts";

export const AnnotationV1 = obj({
	key: str({ max: 64 }),
	n: num(),
	kind: oneOf("lasso", "rect"),
	text: str({ max: TEXT_MAX }),
	color: oneOf(...COLORS),
	done: bool(),
	place: Place,
	anchor: Anchor,
	box: obj({ x: num(), y: num(), w: num(), h: num(), anchorW: num(), anchorH: num() }),
	points: arr(num()),
	quote: str({ max: QUOTE_MAX }),
	element: str({ max: 600 }),
	hooks: str({ max: 600 }),
});
export type AnnotationV1 = Static<typeof AnnotationV1>;
