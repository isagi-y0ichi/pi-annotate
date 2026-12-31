// A box people put where they like: dragged by its grip, back in its own place on a double press of it.

import { nullable, num, obj } from "@earendil-works/pi-roam/v1";
import { type PageSlot, plugin, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type CSSProperties, type PointerEvent, useRef } from "react";

const Spot = nullable(obj({ x: num(), y: num() }));
type Spot = { readonly x: number; readonly y: number } | null;
const web = plugin("isagi.annotations");
const options = { initial: null, stored: { version: 1, schema: Spot } } as const;
export const PanelSpot: PageSlot<Spot> = web.pageSlot<Spot>("panel-spot", options);
export const BarSpot: PageSlot<Spot> = web.pageSlot<Spot>("bar-spot", options);

const EDGE = 8;

/** `box` for the box itself, `grip` for the part it is dragged by. */
export function useMovable(slot: PageSlot<Spot>) {
	const ref = useRef<HTMLElement>(null);
	const [spot, setSpot] = usePageSlot(slot);
	// The window may be smaller than when it was put there.
	const style: CSSProperties | undefined =
		spot === null
			? undefined
			: {
					left: `clamp(${EDGE}px, ${spot.x}px, max(${EDGE}px, 100vw - 100px))`,
					top: `clamp(${EDGE}px, ${spot.y}px, max(${EDGE}px, 100vh - 60px))`,
					right: "auto",
					bottom: "auto",
					translate: "none",
				};
	const onPointerDown = (event: PointerEvent<HTMLElement>) => {
		const box = ref.current;
		if (event.button !== 0 || box === null || (event.target as Element).closest("button, input") !== null) return;
		// The keyboard stays where it is.
		event.preventDefault();
		const grip = event.currentTarget;
		const from = box.getBoundingClientRect();
		const [startX, startY] = [event.clientX, event.clientY];
		const keep = (at: number, size: number, room: number) =>
			Math.round(Math.max(EDGE, Math.min(at, room - size - EDGE)));
		grip.setPointerCapture(event.pointerId);
		const off = new AbortController();
		const on = { signal: off.signal };
		grip.addEventListener(
			"pointermove",
			(moved) => {
				const { clientX, clientY } = moved as globalThis.PointerEvent;
				const [dx, dy] = [clientX - startX, clientY - startY];
				if (Math.hypot(dx, dy) < 3) return;
				setSpot({ x: keep(from.x + dx, from.width, innerWidth), y: keep(from.y + dy, from.height, innerHeight) });
			},
			on,
		);
		for (const end of ["pointerup", "pointercancel"] as const) grip.addEventListener(end, () => off.abort(), on);
	};
	const onDoubleClick = (event: { readonly target: EventTarget }) => {
		if ((event.target as Element).closest("button, input") === null) setSpot(null);
	};
	return { box: { ref: ref as never, style }, grip: { onPointerDown, onDoubleClick } };
}
