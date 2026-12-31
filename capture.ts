// Reads what is under a fresh mark: the element it sticks to, the text inside it, and words for the agent.

import { headText, hooksOf } from "./anchor.ts";
import { type Box, likeness } from "./shape.ts";

const GRID = 9;
const WORDS_MAX = 600;

export type Captured = {
	readonly element: Element;
	readonly quote: string;
	readonly described: string;
	readonly hooks: string;
};

const rectOf = (element: Element): Box => {
	const { x, y, width, height } = element.getBoundingClientRect();
	return { x, y, w: width, h: height };
};

/** The element on top at a point, `layer` (the marks themselves) looked through. */
export function topAt(x: number, y: number, layer: Element): Element | undefined {
	return document.elementsFromPoint(x, y).find((element) => !layer.contains(element));
}

/** `within` says whether a point is in the mark. */
export function capture(box: Box, within: (x: number, y: number) => boolean, layer: Element): Captured | undefined {
	const seen = new Set<Element>();
	for (let i = 0; i < GRID; i++)
		for (let j = 0; j < GRID; j++) {
			const [x, y] = [box.x + (box.w * (i + 0.5)) / GRID, box.y + (box.h * (j + 0.5)) / GRID];
			if (!within(x, y)) continue;
			let at: Element | null | undefined = topAt(x, y, layer);
			while (at != null && at !== document.body && at !== document.documentElement && !seen.has(at)) {
				seen.add(at);
				at = at.parentElement;
			}
		}
	let element: Element | undefined;
	let best = -1;
	for (const candidate of seen) {
		// Parts of a drawing are no names to find again; the drawing is.
		if (candidate instanceof SVGElement && !(candidate instanceof SVGSVGElement)) continue;
		const like = likeness(rectOf(candidate), box);
		if (like > best) [element, best] = [candidate, like];
	}
	if (element === undefined) return undefined;
	return {
		element,
		quote: textIn(box, within, layer),
		described: `${describe(element)}${alsoIn(within, layer, element)}`.slice(0, 600),
		hooks: hooksAround(element),
	};
}

/** The words whose middle is in the mark and which nothing covers, as lines. */
function textIn(box: Box, within: (x: number, y: number) => boolean, layer: Element): string {
	const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) => {
		if (node instanceof Text) return node.data.trim() === "" ? NodeFilter.FILTER_SKIP : NodeFilter.FILTER_ACCEPT;
		if (node === layer || node instanceof HTMLStyleElement || node instanceof HTMLScriptElement)
			return NodeFilter.FILTER_REJECT;
		const { w, h, ...at } = rectOf(node as Element);
		const apart = at.x > box.x + box.w || at.x + w < box.x || at.y > box.y + box.h || at.y + h < box.y;
		return w > 0 && h > 0 && apart ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
	});
	const range = document.createRange();
	let text = "";
	let count = 0;
	let bottom = -Infinity;
	while (walk.nextNode() && count < WORDS_MAX) {
		const node = walk.currentNode as Text;
		range.selectNodeContents(node);
		const whole = range.getBoundingClientRect();
		if (whole.bottom < box.y || whole.top > box.y + box.h) continue;
		for (const { 0: word, index } of node.data.matchAll(/\S+/g)) {
			range.setStart(node, index);
			range.setEnd(node, index + word.length);
			const { x, y, width, height } = range.getBoundingClientRect();
			const [cx, cy] = [x + width / 2, y + height / 2];
			if (width === 0 || !within(cx, cy)) continue;
			const top = topAt(cx, cy, layer);
			if (top === undefined || !(top.contains(node) || node.parentElement!.contains(top))) continue;
			text += text === "" ? word : `${cy > bottom ? "\n" : " "}${word}`;
			bottom = y + height;
			if (++count >= WORDS_MAX) break;
		}
	}
	return text.slice(0, 2000);
}

function describe(element: Element): string {
	const role = element.getAttribute("role");
	const label = element.getAttribute("aria-label");
	const text = headText(element);
	const sealed =
		element instanceof HTMLIFrameElement ? " (a sealed frame: what it shows can't be read from here)" : "";
	const style = getComputedStyle(element);
	const look = [
		`font ${style.fontSize}/${style.lineHeight} ${style.fontWeight}`,
		`color ${style.color}`,
		`background ${style.backgroundColor}`,
		`padding ${style.padding}`,
		...(style.gap === "normal" || style.gap === "" ? [] : [`gap ${style.gap}`]),
	].join("; ");
	const name = `<${element.localName}${role === null ? "" : ` role="${role}"`}${label === null ? "" : ` aria-label="${label.slice(0, 100)}"`}>`;
	const { w, h } = rectOf(element);
	return `${name}${sealed}${text === "" ? "" : ` starting "${text}"`}, ${Math.round(w)}×${Math.round(h)} px; ${look}`.slice(
		0,
		420,
	);
}

/** Drawn things under the mark that have a name or a status but are not its element: an icon, an animation. */
function alsoIn(within: (x: number, y: number) => boolean, layer: Element, element: Element): string {
	const found = new Set<string>();
	for (const at of document.querySelectorAll("img, [role='img'], [data-working], [aria-busy='true'], video, canvas")) {
		const { x, y, w, h } = rectOf(at);
		if (w === 0 || at === element || layer.contains(at) || !within(x + w / 2, y + h / 2)) continue;
		if (!at.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
		const label = at.getAttribute("aria-label") ?? at.getAttribute("alt") ?? "";
		const moving = at.getAnimations({ subtree: true }).length > 0 ? ", animated" : "";
		found.add(
			`<${at.localName}>${label === "" ? "" : ` "${label.slice(0, 60)}"`} ${hooksOf(at).join(" ")}${moving}`.trim(),
		);
	}
	return found.size === 0 ? "" : `. Also inside the mark: ${[...found].slice(0, 4).join("; ")}`;
}

function hooksAround(element: Element): string {
	const names = new Set<string>();
	for (let at: Element | null = element; at !== null && names.size < 10; at = at.parentElement)
		for (const name of hooksOf(at)) names.add(name);
	return [...names].slice(0, 10).join(", ");
}
