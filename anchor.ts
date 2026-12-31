// The element a mark sticks to: naming it so that it is found again after a reload, and finding it.

import type { Anchor } from "./contract.ts";

const HEAD = 80;
/** Attributes of a state, which come and go on the same element. */
const STATES =
	/^data-(open|closed|active|selected|highlighted|disabled|focused|pressed|checked|unchecked|starting-style|ending-style|popup-open|narrow|scrolling|hovering|dragging|touch-press|has-.*|focus-.*|side|align|orientation|instant|nested.*|swip.*|overflow-.*|base-ui-.*)$/;
/** Attributes whose value names one element among its like. */
const NAMED = ["data-scroll-anchor", "data-transcript", "data-row-key", "data-switch", "aria-label", "name", "href"];

/** The start of an element's text, one space between words. Reads no more of it than needed. */
export function headText(element: Element): string {
	const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	let text = "";
	while (text.length < HEAD && walk.nextNode()) text = `${text} ${walk.currentNode.nodeValue}`.replace(/\s+/g, " ");
	return text.trim().slice(0, HEAD);
}

export function anchorOf(element: Element): Anchor {
	return { path: pathOf(element), tag: element.localName, text: headText(element) };
}

function pathOf(element: Element): string {
	let path = "";
	for (let at: Element | null = element; at !== null && at !== document.body; at = at.parentElement) {
		for (const own of ownNames(at)) {
			const named = `${own}${path}`;
			if (named.length <= 2000 && document.querySelectorAll(named).length === 1) return named;
		}
		const next = ` > ${ownNames(at)[0] ?? ""}${nth(at)}${path}`;
		if (next.length > 1900) break;
		path = next;
	}
	return `body${path}`;
}

function nth(element: Element): string {
	let at = 1;
	for (let before = element.previousElementSibling; before !== null; before = before.previousElementSibling)
		if (before.localName === element.localName) at++;
	return `:nth-of-type(${at})`;
}

/** Selectors of an element by its own lasting attributes, the most telling first; its tag alone last. */
function ownNames(element: Element): readonly string[] {
	const tag = CSS.escape(element.localName);
	const names: string[] = [];
	for (const name of NAMED) {
		const value = element.getAttribute(name);
		if (value !== null && value !== "" && value.length <= 200) names.push(`${tag}[${name}="${CSS.escape(value)}"]`);
	}
	const role = element.getAttribute("role");
	if (role === "dialog" || role === "alertdialog") names.push(`${tag}[role="${role}"]`);
	for (const name of hooksOf(element)) names.push(`${tag}[${name}]`);
	names.push(tag);
	return names;
}

/** An element's lasting `data-` attributes, by which its source is found. */
export function hooksOf(element: Element): readonly string[] {
	return element.getAttributeNames().filter((name) => /^data-[a-z]+(-[a-z]+)*$/.test(name) && !STATES.test(name));
}

/** The element `anchor` names, or nothing when it isn't on the page now. */
export function find(anchor: Anchor): Element | undefined {
	let found: Element | null = null;
	try {
		found = document.querySelector(anchor.path);
	} catch {
		// A selector of another version: its text may still find it.
	}
	if (found !== null && isIt(found, anchor)) return found;
	// Moved: the one element of its kind with the same text.
	if (anchor.text.length < 4) return undefined;
	const same = [...document.getElementsByTagName(anchor.tag)].filter((element) => headText(element) === anchor.text);
	return same.length === 1 ? same[0] : undefined;
}

/** Whether `element` still is the one meant: a place in the page may show something else by now. */
export function isIt(element: Element, anchor: Anchor): boolean {
	if (element.localName !== anchor.tag) return false;
	// A message or row by its own id, whatever it says now.
	if (/\[(data-scroll-anchor|data-row-key)=[^\]]*\]$/.test(anchor.path)) return true;
	const now = headText(element);
	if (now === anchor.text) return true;
	if (now === "" || anchor.text === "") return false;
	let common = 0;
	while (common < now.length && now[common] === anchor.text[common]) common++;
	return common >= Math.max(3, Math.min(24, anchor.text.length * 0.6));
}
