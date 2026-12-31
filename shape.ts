// The geometry of marks: strokes as SVG paths that look drawn by hand, and what is inside one.

export type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };

export function boxOf(points: readonly number[]): Box {
	let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
	for (let i = 0; i < points.length; i += 2) {
		left = Math.min(left, points[i]!);
		right = Math.max(right, points[i]!);
		top = Math.min(top, points[i + 1]!);
		bottom = Math.max(bottom, points[i + 1]!);
	}
	return { x: left, y: top, w: right - left, h: bottom - top };
}

/** `points` in `box`, each from 0 to 1, thinned to at most `most` points. */
export function normalized(points: readonly number[], box: Box, most: number): number[] {
	const count = points.length / 2;
	const step = Math.max(1, (count - 1) / (most - 1));
	const kept: number[] = [];
	for (let at = 0; at < count - 0.5; at += step) {
		const i = Math.round(at) * 2;
		kept.push(round((points[i]! - box.x) / (box.w || 1)), round((points[i + 1]! - box.y) / (box.h || 1)));
	}
	return kept;
}

const round = (value: number) => Math.round(value * 1000) / 1000;

/** Whether a point is inside the stroke, its end joined to its start. */
export function inside(points: readonly number[], x: number, y: number): boolean {
	let within = false;
	for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
		const [x1, y1, x2, y2] = [points[i]!, points[i + 1]!, points[j]!, points[j + 1]!];
		if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) within = !within;
	}
	return within;
}

/** How much two boxes are the same one: their common area by the area of both. */
export function likeness(a: Box, b: Box): number {
	const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
	const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
	if (w <= 0 || h <= 0) return 0;
	return (w * h) / (a.w * a.h + b.w * b.h - w * h);
}

/** A smooth path through `points`. */
export function strokePath(points: readonly number[]): string {
	if (points.length < 4) return "";
	let d = `M${fixed(points[0]!)} ${fixed(points[1]!)}`;
	for (let i = 2; i < points.length - 2; i += 2) {
		const [x, y] = [points[i]!, points[i + 1]!];
		d += `Q${fixed(x)} ${fixed(y)} ${fixed((x + points[i + 2]!) / 2)} ${fixed((y + points[i + 3]!) / 2)}`;
	}
	return `${d}L${fixed(points.at(-2)!)} ${fixed(points.at(-1)!)}`;
}

const fixed = (value: number) => value.toFixed(1);

/** A rectangle as a hand draws it: four sides that bow a little and run past their corners. The same for one `seed`. */
export function rectPath(w: number, h: number, seed: string): string {
	const random = randomOf(seed);
	const off = (by: number) => (random() - 0.5) * 2 * by;
	const slack = Math.min(4, Math.min(w, h) / 8);
	const side = (x1: number, y1: number, x2: number, y2: number) => {
		const length = Math.hypot(x2 - x1, y2 - y1) || 1;
		const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length];
		const over = slack * (0.4 + random());
		const bow = off(slack * 0.9);
		const [mx, my] = [(x1 + x2) / 2 - uy * bow, (y1 + y2) / 2 + ux * bow];
		const from = `${fixed(x1 - ux * over + off(1))} ${fixed(y1 - uy * over + off(1))}`;
		const to = `${fixed(x2 + ux * over + off(1))} ${fixed(y2 + uy * over + off(1))}`;
		return `M${from}Q${fixed(mx)} ${fixed(my)} ${to}`;
	};
	return side(0, 0, w, 0) + side(w, 0, w, h) + side(w, h, 0, h) + side(0, h, 0, 0);
}

function randomOf(seed: string): () => number {
	let state = 7;
	for (const letter of seed) state = (Math.imul(state, 31) + letter.codePointAt(0)!) >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 2 ** 32;
	};
}

export type Point = readonly [number, number];

/** The point of a mark's line nearest to `box`: where its dot sits, and the arrow from its words ends. */
export function nearestOn(line: readonly number[], box: Box): Point {
	let best: Point = [line[0]!, line[1]!];
	let least = Infinity;
	for (let i = 0; i < line.length; i += 2) {
		const [x, y] = [line[i]!, line[i + 1]!];
		const [ex, ey] = edgeOf(box, x, y);
		// The middle decides between points as near as each other: along a side that faces the words.
		const far = Math.hypot(x - ex, y - ey) + Math.hypot(x - box.x - box.w / 2, y - box.y - box.h / 2) * 0.05;
		if (far < least) [best, least] = [[x, y], far];
	}
	return best;
}

/** The point of `box` nearest to a point. */
function edgeOf({ x, y, w, h }: Box, toX: number, toY: number): Point {
	return [Math.max(x, Math.min(toX, x + w)), Math.max(y, Math.min(toY, y + h))];
}

/** The sides of a rectangle as points, close enough together for a dot to sit anywhere on them. */
export function sidesOf({ x, y, w, h }: Box): number[] {
	const line: number[] = [];
	const steps = 24;
	for (let i = 0; i <= steps; i++) {
		const part = i / steps;
		line.push(x + w * part, y, x + w, y + h * part, x + w * part, y + h, x, y + h * part);
	}
	return line;
}

/** An arrow as a hand draws it, from words in `box` to a dot of `radius` at `to`; none where they are too close. */
export function arrowPath(box: Box, to: Point, radius: number, seed: string): string {
	const [sx, sy] = edgeOf(box, to[0], to[1]);
	const whole = Math.hypot(to[0] - sx, to[1] - sy);
	const length = whole - radius - 7;
	if (length < 10) return "";
	const random = randomOf(seed);
	const [ux, uy] = [(to[0] - sx) / whole, (to[1] - sy) / whole];
	const [x1, y1] = [sx + ux * 4, sy + uy * 4];
	const [x2, y2] = [sx + ux * (4 + length), sy + uy * (4 + length)];
	// Bowed to one side, more the longer it is, always the same way for one mark.
	const bow = Math.min(26, length * (0.16 + random() * 0.1)) * (random() < 0.5 ? -1 : 1);
	const [cx, cy] = [(x1 + x2) / 2 - uy * bow, (y1 + y2) / 2 + ux * bow];
	// The head points along the line's end, one stroke a little longer than the other.
	const angle = Math.atan2(y2 - cy, x2 - cx);
	const size = Math.min(9, 4 + length * 0.12);
	const wing = (turn: number, long: number) =>
		`${fixed(x2 - Math.cos(angle + turn) * long)} ${fixed(y2 - Math.sin(angle + turn) * long)}`;
	const tip = `${fixed(x2)} ${fixed(y2)}`;
	const line = `M${fixed(x1)} ${fixed(y1)}Q${fixed(cx)} ${fixed(cy)} ${tip}`;
	return `${line}M${wing(0.55, size)}L${tip}L${wing(-0.6, size * (0.85 + random() * 0.3))}`;
}
