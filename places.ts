// Which screen a mark belongs to, read from the address and from where its element is.

import type { Place } from "./contract.ts";

/** The parts of the app that are there on every page: the coding app's sidebar and the window's title bar. */
const FRAME = "[data-coding-rail-scroll], [data-coding-rail], [data-coding-rail-foot]";
export const DIALOG = "[role='dialog'], [role='alertdialog']";

/** An address as its page (without panes and tabs, so opening one keeps the page's marks) and its modal route. */
export function partsOf(address: string): { readonly page: string; readonly modal: string } {
	const modal = /[?&]modal=([^&]*)/.exec(address)?.[1] ?? "";
	const path = address.split("?")[0]!;
	const piece = path.indexOf("/-/");
	return { page: piece < 0 ? path : path.slice(0, piece), modal };
}

/** The innermost workspace a page's path names: `/w/<pi>/<project>/<session>`. */
export function workspaceOf(page: string): string {
	const [, first, ...rest] = page.split("/");
	if (first !== "w") return "";
	const end = rest.findIndex((part) => ["t", "p", "g", "settings"].includes(part));
	return (end < 0 ? rest : rest.slice(0, end)).at(-1) ?? "";
}

export function placeOf(element: Element, address: string): Place {
	const { page, modal } = partsOf(address);
	const dialog = element.closest(DIALOG);
	const at = { address: address.slice(0, 2000) };
	if (element.closest(FRAME) !== null || (dialog === null && element.closest("main") === null))
		return { ...at, scope: "app", id: "", workspace: "", title: "" };
	if (dialog !== null && modal !== "")
		return { ...at, scope: "modal", id: modal, workspace: "", title: titleOf(dialog) };
	return {
		...at,
		scope: "page",
		id: page.slice(0, 1000),
		workspace: workspaceOf(page),
		title: document.title.slice(0, 200),
	};
}

function titleOf(dialog: Element): string {
	const labelled = dialog.getAttribute("aria-labelledby");
	const title = labelled === null ? null : document.getElementById(labelled);
	const section = dialog.querySelector("[aria-current]")?.textContent?.trim() ?? "";
	const name = (title?.textContent ?? dialog.getAttribute("aria-label") ?? "").trim();
	return [name, section]
		.filter((part, i, all) => part !== "" && all.indexOf(part) === i)
		.join(" › ")
		.slice(0, 200);
}

/** Whether the address shows `place`. A modal route without its section is its first one: the anchor decides there. */
export function isAt(place: Place, address: string): boolean {
	const { page, modal } = partsOf(address);
	if (place.scope === "app") return true;
	if (place.scope === "page") return place.id === page;
	const [a, b] = [place.id, modal];
	return a === b || (a.split("/")[0] === b.split("/")[0] && !(a.includes("/") && b.includes("/")));
}

/** The address to open so that `place` shows, or nothing when it does already. A modal opens over the page there is. */
export function wayTo(place: Place, address: string): string | undefined {
	if (isAt(place, address)) return undefined;
	if (place.scope !== "modal") return place.address;
	const page = address.replace(/[?&]modal=[^&]*/, "");
	return `${page}${page.includes("?") ? "&" : "?"}modal=${place.id}`;
}
