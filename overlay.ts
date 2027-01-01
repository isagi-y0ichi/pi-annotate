// The marks over the whole window: drawing them, and keeping each on its element while pages scroll, change, close and
// open. It draws outside React, since marks move on each frame; `annotations-hold.tsx` gives it the saved annotations
// and saves what it says.

import { anchorOf, find, isIt } from "./anchor.ts";
import styles from "./annotations.module.css";
import { capture, topAt } from "./capture.ts";
import { type Annotation, type Color, POINTS_MAX, TEXT_MAX } from "./contract.ts";
import { DIALOG, isAt, partsOf, placeOf, wayTo } from "./places.ts";
import {
	arrowPath,
	type Box,
	boxOf,
	inside,
	nearestOn,
	normalized,
	type Point,
	rectPath,
	sidesOf,
	strokePath,
} from "./shape.ts";

export type Tool = "lasso" | "rect";
export type Seen = { readonly here: ReadonlySet<string>; readonly page: string; readonly modal: string };

export type OverlayHost = {
	readonly words: { readonly write: string };
	readonly save: (annotation: Annotation) => void;
	/** A mark's number was pressed. */
	readonly open: (key: string | undefined) => void;
	/** Drawing began or ended. */
	readonly drawing: (on: boolean) => void;
	readonly tool: (tool: Tool) => void;
	/** Which marks show now, and the address they show at. */
	readonly seen: (seen: Seen) => void;
	/** Goes to an address. */
	readonly navigate: (address: string) => void;
	readonly notFound: (annotation: Annotation) => void;
	/** A mark was to be gone to while all are hidden. */
	readonly isHidden: () => void;
	readonly undo: () => void;
	readonly redo: () => void;
};

type Shown = {
	annotation: Annotation;
	readonly group: SVGGElement;
	readonly line: SVGPathElement;
	/** From the words to the dot. */
	readonly arrow: SVGPathElement;
	readonly badge: HTMLButtonElement;
	readonly label: HTMLDivElement;
	element: Element | undefined;
	/** The size its line was drawn for. */
	drawn: string;
	/** Where its element was when last compared. */
	where: string;
	/** Where its number sits: on its line, nearest to its words. */
	dot: Point;
	/** Where it is while it shows. */
	at: Box | undefined;
};

type Held = {
	readonly shown: Shown;
	readonly what: "mark" | "label";
	/** Where the mark was when it was taken. */
	readonly at: Box;
	/** Where its words were. */
	from?: Box;
	dx: number;
	dy: number;
};

const SVG = "http://www.w3.org/2000/svg";
const LABEL_W = 200;
/** Between a mark and its words where the person hasn't put them: room for the arrow. */
const REACH = 46;
const DOT = 9;
/** How long marks follow their elements after a change of the page: its transitions move them without a word. */
const FOLLOW_MS = 450;
const LOOK_MS = 200;
/** How often marks are compared with where their elements are. */
const DRIFT_MS = 150;
const FIND_MS = 6000;
const EARLIER = "[data-transcript-edge='more'], [data-transcript-load-earlier]";

const still = matchMedia("(prefers-reduced-motion: reduce)");
/** The page's address as Pi writes it in links: its app on an Android home screen puts `/pwa` in front. */
const address = () => location.pathname.replace(/^\/pwa(?=\/|$)/, "") + location.search;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string | undefined) {
	const made = document.createElement(tag);
	if (className !== undefined) made.className = className;
	return made;
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, className?: string) {
	const made = document.createElementNS(SVG, tag);
	if (className !== undefined) made.setAttribute("class", className);
	return made;
}

export class Overlay {
	readonly root = el("div", styles.layer);
	/** Where React draws: the drawing bar and the panel, and the tools of an open mark. */
	readonly ui = el("div", styles.ui);
	readonly tools = el("div", styles.tools);
	readonly #host: OverlayHost;
	readonly #svg = svg("svg", styles.svg);
	readonly #live = svg("path", styles.line);
	readonly #labels = el("div", undefined);
	readonly #shown = new Map<string, Shown>();
	readonly #off = new AbortController();
	readonly #changes: MutationObserver;
	/** What is in the person's hand: a whole mark, or only its words. */
	#held: Held | undefined;
	#frame = 0;
	#follow = 0;
	#watch: ReturnType<typeof setInterval>;
	#looked = 0;
	#looking: ReturnType<typeof setTimeout> | undefined;
	#hidden = false;
	#drawing = false;
	#tool: Tool = "lasso";
	#color: Color = "red";
	#stroke: number[] | undefined;
	#editor:
		| {
				readonly area: HTMLTextAreaElement;
				readonly finish: (save: boolean) => void;
				readonly paint: (color: Color) => void;
		  }
		| undefined;
	#current: string | undefined;
	#open: string | undefined;
	#going = 0;
	#said = "";

	constructor(host: OverlayHost) {
		this.#host = host;
		this.root.popover = "manual";
		this.root.tabIndex = -1;
		this.root.dataset.annotationsLayer = "";
		this.#svg.setAttribute("aria-hidden", "true");
		this.#svg.append(this.#live);
		this.root.append(this.#svg, this.#labels, this.tools, this.ui);
		this.#settle();
		const on = { signal: this.#off.signal };
		this.root.addEventListener("pointerdown", (event) => this.#begin(event), on);
		this.root.addEventListener("wheel", (event) => this.#wheel(event), { ...on, passive: true });
		this.root.addEventListener("keydown", (event) => this.#key(event), on);
		document.addEventListener("scroll", () => this.#wake(), { ...on, capture: true, passive: true });
		window.addEventListener("resize", () => this.#wake(), on);
		window.addEventListener("popstate", () => this.#look(), on);
		for (const moving of ["transitionrun", "transitionend", "animationend", "load"])
			document.addEventListener(moving, (event) => this.#stirred(event), { ...on, capture: true });
		// What no event tells: a style sheet or a font that came late, another plugin's layout.
		this.#watch = setInterval(() => {
			if (!document.hidden && this.#drifted()) this.#wake(FOLLOW_MS);
		}, DRIFT_MS);
		this.#changes = new MutationObserver((records) => {
			if (records.every(({ target }) => this.root.contains(target))) return;
			this.#look();
		});
		this.#changes.observe(document.body, {
			childList: true,
			subtree: true,
			characterData: true,
			attributes: true,
			attributeFilter: ["class", "style", "hidden", "data-open", "data-closed", "aria-expanded"],
		});
	}

	close(): void {
		this.#editor?.finish(true);
		this.#off.abort();
		this.#changes.disconnect();
		cancelAnimationFrame(this.#frame);
		clearTimeout(this.#looking);
		clearInterval(this.#watch);
		this.root.remove();
	}

	sync(annotations: readonly Annotation[]): void {
		const kept = new Set(annotations.map(({ key }) => key));
		for (const [key, shown] of this.#shown) if (!kept.has(key)) this.#take(shown);
		for (const annotation of annotations) {
			const shown = this.#shown.get(annotation.key) ?? this.#show(annotation);
			shown.annotation = annotation;
			this.#draw(shown);
			if (isAt(annotation.place, address())) this.#elementOf(shown);
		}
		this.#look();
	}

	hide(hidden: boolean): void {
		this.#hidden = hidden;
		// Nothing gone to before comes back on its own.
		if (hidden) {
			this.#going++;
			this.#current = undefined;
		}
		this.#wake();
	}

	/** A mark is dealt with: it is no longer the one gone to, which would keep it on the screen. */
	leave(key: string): void {
		if (this.#current !== key) return;
		this.#going++;
		this.#current = undefined;
		this.#wake();
	}

	/** The mark whose tools are open. */
	opened(key: string | undefined): void {
		this.#open = key;
		this.#wake();
	}

	pick(tool: Tool, color: Color): void {
		this.#tool = tool;
		// Picked while a mark is written on: that mark's too.
		if (color !== this.#color) this.#editor?.paint(color);
		this.#color = color;
		this.#live.dataset.color = color;
	}

	/** Starts or ends drawing: the page under the marks takes no presses meanwhile. */
	draw(on: boolean): void {
		if (on === this.#drawing) return;
		if (!on) this.#editor?.finish(true);
		this.#drawing = on;
		this.#stroke = undefined;
		this.#live.removeAttribute("d");
		this.root.toggleAttribute("data-drawing", on);
		this.#settle();
		if (on) this.root.focus({ preventScroll: true });
		this.#host.drawing(on);
	}

	/** Writes on a mark that is there. */
	edit(key: string): void {
		const shown = this.#shown.get(key);
		if (shown?.at === undefined) return;
		shown.label.hidden = true;
		this.#write(
			shown.at,
			shown.annotation.color,
			shown.annotation.text,
			(text, color) => {
				const { annotation } = shown;
				if (text !== undefined && (text !== annotation.text || color !== annotation.color))
					this.#host.save({ ...annotation, text, color });
				this.#wake();
			},
			shown.annotation.label,
		);
	}

	/** Opens the screen a mark is on, scrolls to it and draws it again. */
	async go(key: string): Promise<void> {
		const shown = this.#shown.get(key);
		if (shown === undefined) return;
		if (this.#hidden) {
			this.#host.isHidden();
			return;
		}
		const turn = ++this.#going;
		this.#current = key;
		const { annotation } = shown;
		const way = wayTo(annotation.place, address());
		if (way !== undefined) this.#host.navigate(way);
		// A page mark under an open screen: that one goes first.
		else if (annotation.place.scope === "page" && partsOf(address()).modal !== "")
			this.#host.navigate(address().replace(/[?&]modal=[^&]*/, ""));
		const start = performance.now();
		let pages = 0;
		for (;;) {
			const element = isAt(annotation.place, address()) ? this.#elementOf(shown) : undefined;
			if (element?.checkVisibility()) {
				element.scrollIntoView({ block: "center", inline: "nearest", behavior: still.matches ? "auto" : "smooth" });
				break;
			}
			// A message further back than the chat has loaded.
			const edge = /data-scroll-anchor/.test(annotation.anchor.path) ? document.querySelector(EARLIER) : null;
			if (edge !== null && performance.now() - start > 600 && pages++ < 40) {
				const scroller = edge.closest("[data-transcript-scroller]");
				if (scroller !== null) scroller.scrollTop = 0;
				if (edge instanceof HTMLButtonElement) edge.click();
			} else if (performance.now() - start > FIND_MS) return this.#host.notFound(annotation);
			await new Promise((done) => setTimeout(done, 150));
			if (turn !== this.#going || this.#off.signal.aborted) return;
		}
		this.#wake(1200);
		shown.line.animate?.(
			still.matches
				? [{ opacity: 0.3 }, { opacity: 1 }]
				: [
						{ strokeDasharray: "1", strokeDashoffset: "1" },
						{ strokeDasharray: "1", strokeDashoffset: "0" },
					],
			{ duration: 900, easing: "ease-in-out" },
		);
	}

	// ── The marks ──────────────────────────────────────────────────────────────────────────────────────────────────

	#show(annotation: Annotation): Shown {
		const { key } = annotation;
		const shown: Shown = {
			annotation,
			group: svg("g"),
			line: svg("path", styles.line),
			arrow: svg("path", styles.arrow),
			badge: el("button", styles.badge),
			label: el("div", styles.label),
			element: undefined,
			drawn: "",
			where: "",
			dot: [0, 0],
			at: undefined,
		};
		shown.line.setAttribute("pathLength", "1");
		// Until it has its place.
		for (const part of [shown.group, shown.badge, shown.label]) part.style.display = "none";
		shown.badge.type = "button";
		shown.badge.dataset.annotation = key;
		shown.badge.addEventListener("pointerdown", (event) => this.#grab(event, shown, "mark"));
		shown.line.addEventListener("pointerdown", (event) => this.#grab(event, shown, "mark"));
		shown.label.addEventListener("pointerdown", (event) => this.#grab(event, shown, "label"));
		shown.label.addEventListener("dblclick", () => this.edit(key));
		shown.label.tabIndex = -1;
		// A press by the keyboard; the pointer's are `#grab`'s.
		shown.badge.addEventListener("click", (event) => event.detail === 0 && this.#toggle(key));
		shown.group.append(shown.line, shown.arrow);
		this.#svg.append(shown.group);
		this.#labels.append(shown.badge, shown.label);
		this.#shown.set(key, shown);
		return shown;
	}

	#toggle(key: string): void {
		this.#host.open(this.#open === key ? undefined : key);
	}

	/** Drags a mark or its words; a press that goes nowhere opens the mark's tools. */
	#grab(event: PointerEvent, shown: Shown, what: "mark" | "label"): void {
		event.stopPropagation();
		if (event.button !== 0 || shown.at === undefined || this.#editor !== undefined) return;
		event.preventDefault();
		const grip = event.currentTarget as HTMLElement | SVGElement;
		(what === "label" ? shown.label : shown.badge).focus({ preventScroll: true });
		grip.setPointerCapture(event.pointerId);
		const { at } = shown;
		const held: Held = { shown, what, at, dx: 0, dy: 0 };
		let moved = false;
		const off = new AbortController();
		const on = { signal: off.signal };
		const move = ({ clientX, clientY }: PointerEvent) => {
			held.dx = clientX - event.clientX;
			held.dy = clientY - event.clientY;
			if (!moved && Math.hypot(held.dx, held.dy) < 4) return;
			moved = true;
			this.#held = held;
			this.root.toggleAttribute("data-moving", true);
			this.#wake();
		};
		const end = (drop: boolean) => {
			off.abort();
			this.#held = undefined;
			this.root.toggleAttribute("data-moving", false);
			if (drop && !moved) this.#toggle(shown.annotation.key);
			else if (drop && held.what === "label" && held.from !== undefined)
				this.#putLabel(shown, at, { ...held.from, x: held.from.x + held.dx, y: held.from.y + held.dy });
			else if (drop && what === "mark") this.#putMark(shown, held);
			this.#wake();
		};
		grip.addEventListener("pointermove", (e) => move(e as PointerEvent), on);
		grip.addEventListener("pointerup", () => end(true), on);
		grip.addEventListener("pointercancel", () => end(false), on);
		this.root.addEventListener(
			"keydown",
			(pressed) => {
				if (pressed.key !== "Escape") return;
				pressed.preventDefault();
				pressed.stopImmediatePropagation();
				end(false);
			},
			{ ...on, capture: true },
		);
	}

	#putLabel(shown: Shown, at: Box, spot: Box): void {
		const { x, y } = put(at, { x: spot.x - at.x, y: spot.y - at.y }, spot.w, spot.h)!;
		this.#change(shown, { ...shown.annotation, label: { x: x - at.x, y: y - at.y } });
	}

	/** A mark let go sticks to what is under it now. */
	#putMark(shown: Shown, { at, dx, dy }: { readonly at: Box; readonly dx: number; readonly dy: number }): void {
		const box = {
			...at,
			x: clamp(at.x + dx, 12 - at.w / 2, innerWidth - at.w / 2 - 12),
			y: clamp(at.y + dy, 12 - at.h / 2, innerHeight - at.h / 2 - 12),
		};
		const { annotation } = shown;
		const stroke = pointsAt(annotation.points, box);
		const under = this.#under(box, annotation.kind, stroke);
		if (under !== undefined) this.#change(shown, { ...annotation, ...under });
	}

	/** Shows a change at once, before the server has it. */
	#change(shown: Shown, next: Annotation): void {
		shown.annotation = next;
		shown.element = undefined;
		this.#elementOf(shown);
		this.#host.save(next);
	}

	#draw(shown: Shown): void {
		const { n, text, color, done } = shown.annotation;
		for (const part of [shown.group, shown.badge, shown.label]) {
			part.dataset.color = color;
			part.toggleAttribute("data-done", done);
		}
		shown.badge.textContent = n === 0 ? "" : String(n);
		shown.badge.setAttribute("aria-label", `@${n} ${text}`.trim());
		shown.label.textContent = text;
	}

	#take(shown: Shown): void {
		shown.group.remove();
		shown.badge.remove();
		shown.label.remove();
		this.#shown.delete(shown.annotation.key);
	}

	#elementOf(shown: Shown): Element | undefined {
		const { anchor } = shown.annotation;
		if (shown.element?.isConnected && isIt(shown.element, anchor)) return shown.element;
		shown.element = find(anchor);
		return shown.element;
	}

	/** The page changed: finds the marks' elements again, a few times a second at most, and follows them a while. */
	#look(): void {
		this.#wake(FOLLOW_MS);
		if (this.#looking !== undefined) return;
		const wait = Math.max(0, LOOK_MS - (performance.now() - this.#looked));
		this.#looking = setTimeout(() => {
			this.#looking = undefined;
			this.#looked = performance.now();
			this.#settle();
			const at = address();
			for (const shown of this.#shown.values())
				if (isAt(shown.annotation.place, at)) this.#elementOf(shown);
				else shown.element = undefined;
			this.#wake();
		}, wait);
	}

	/** Something moved or loaded: the marks follow for as long as such things take. */
	#stirred({ target }: Event): void {
		if (target instanceof Node && !this.root.contains(target)) this.#wake(FOLLOW_MS);
	}

	/** Whether an element went from where its mark was last put, or came or went. */
	#drifted(): boolean {
		const now = address();
		for (const shown of this.#shown.values()) {
			const rect =
				shown.element?.isConnected && isAt(shown.annotation.place, now)
					? shown.element.getBoundingClientRect()
					: undefined;
			const where = rect === undefined ? "" : `${rect.x} ${rect.y} ${rect.width} ${rect.height}`;
			if (where === shown.where) continue;
			shown.where = where;
			return true;
		}
		return false;
	}

	#wake(follow = 0): void {
		this.#follow = Math.max(this.#follow, performance.now() + follow);
		if (this.#frame !== 0) return;
		const step = () => {
			this.#frame = 0;
			this.#place();
			if (performance.now() < this.#follow && this.#shown.size > 0) this.#frame = requestAnimationFrame(step);
		};
		this.#frame = requestAnimationFrame(step);
	}

	/**
	 * Keeps the layer inside the screen on top. An open dialog holds the focus and takes presses outside it as its close,
	 * so the marks' own controls have to be part of it.
	 */
	#settle(): void {
		const dialogs = [...document.querySelectorAll(DIALOG)].filter((dialog) => {
			if (this.root.contains(dialog) || !dialog.checkVisibility()) return false;
			return !dialog.hasAttribute("data-closed") && !dialog.hasAttribute("data-ending-style");
		});
		const host = dialogs.at(-1) ?? document.body;
		if (this.root.parentElement !== host) {
			const focused = this.root.contains(document.activeElement) ? document.activeElement : null;
			host.append(this.root);
			if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
		}
		if (!this.root.matches(":popover-open")) this.root.showPopover();
	}

	#place(): void {
		if (!this.root.isConnected) this.#settle();
		const now = address();
		const here = new Set<string>();
		const labels: Box[] = [];
		const held = this.#held;
		const spots = [...this.#shown.values()].map((shown) => {
			if (held?.shown !== shown) return { shown, at: this.#spot(shown, now) };
			const by = held.what === "mark" ? held : { dx: 0, dy: 0 };
			return { shown, at: { ...held.at, x: held.at.x + by.dx, y: held.at.y + by.dy } };
		});
		for (const { shown, at } of spots) {
			const { annotation, group, badge, label } = shown;
			const { key, done } = annotation;
			if (at !== undefined) here.add(key);
			// One done shows only while it is gone to or open; put away, none does.
			const wanted = !this.#hidden && (!done || key === this.#open || key === this.#current);
			const shows = at !== undefined && wanted;
			shown.at = shows ? at : undefined;
			group.style.display = shows ? "" : "none";
			badge.style.display = shows ? "" : "none";
			label.style.display = shows && annotation.text !== "" ? "" : "none";
			group.toggleAttribute("data-current", key === this.#current);
			if (!shows) continue;
			group.setAttribute("transform", `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`);
			const size = `${at.w.toFixed(1)} ${at.h.toFixed(1)}`;
			if (size !== shown.drawn) {
				shown.drawn = size;
				shown.line.setAttribute("d", pathOf(annotation, at));
			}
			let words: Box | undefined;
			if (annotation.text !== "") {
				const { offsetWidth: w, offsetHeight: h } = label;
				let spot = put(at, annotation.label, w, h) ?? labelSpot(at, labels, w, h);
				if (held?.shown === shown && held.what === "label") {
					held.from ??= spot;
					spot = { ...spot, x: held.from.x + held.dx, y: held.from.y + held.dy };
				}
				labels.push(spot);
				words = spot;
				label.style.translate = `${spot.x.toFixed(1)}px ${spot.y.toFixed(1)}px`;
			}
			const line = annotation.kind === "rect" ? sidesOf(at) : pointsAt(annotation.points, at);
			// No words: the top left corner's.
			const dot = nearestOn(line, words ?? { x: at.x, y: at.y, w: 0, h: 0 });
			badge.style.translate = `${(dot[0] - badge.offsetWidth / 2).toFixed(1)}px ${(dot[1] - DOT).toFixed(1)}px`;
			shown.dot = dot;
			const from = words === undefined ? undefined : { ...words, x: words.x - at.x, y: words.y - at.y };
			const to = [dot[0] - at.x, dot[1] - at.y] as const;
			shown.arrow.setAttribute("d", from === undefined ? "" : arrowPath(from, to, DOT, key));
		}
		const open = this.#open === undefined ? undefined : this.#shown.get(this.#open);
		this.tools.style.display = open?.at === undefined ? "none" : "";
		if (open?.at !== undefined) {
			const { offsetWidth: w, offsetHeight: h } = this.tools;
			const [x, above] = [open.dot[0] - w / 2, open.dot[1] - DOT - 8 - h];
			const y = above < 4 ? open.dot[1] + DOT + 8 : above;
			this.tools.style.translate = `${clamp(x, 6, innerWidth - w - 6)}px ${clamp(y, 6, innerHeight - h - 6)}px`;
		}
		const { page, modal } = partsOf(now);
		const said = [page, modal, ...here].join("\n");
		if (said !== this.#said) {
			this.#said = said;
			this.#host.seen({ here, page, modal });
		}
	}

	/** Where a mark is in the window, or nothing while its element is gone, scrolled away or covered. */
	#spot({ annotation, element }: Shown, now: string): Box | undefined {
		if (element === undefined || !element.isConnected || !isAt(annotation.place, now)) return undefined;
		const { box } = annotation;
		const rect = element.getBoundingClientRect();
		if (rect.width === 0 && rect.height === 0) return undefined;
		// An element a little wider or lower than it was takes its mark along; one of another size altogether only moves it.
		const scale = (is: number, was: number) => (is / was > 0.6 && is / was < 1.7 ? is / was : 1);
		const across = scale(rect.width, box.anchorW);
		const down = scale(rect.height, box.anchorH);
		const at = { x: rect.x + box.x * across, y: rect.y + box.y * down, w: box.w * across, h: box.h * down };
		const left = Math.max(at.x, rect.left, 0);
		const right = Math.min(at.x + at.w, rect.right, innerWidth);
		const top = Math.max(at.y, rect.top, 0);
		const bottom = Math.min(at.y + at.h, rect.bottom, innerHeight);
		if (right <= left || bottom <= top) return undefined;
		for (const [x, y] of [
			[0.5, 0.5],
			[0.1, 0.1],
			[0.9, 0.1],
			[0.1, 0.9],
			[0.9, 0.9],
		] as const) {
			const over = topAt(left + (right - left) * x, top + (bottom - top) * y, this.root);
			if (over !== undefined && (over.contains(element) || element.contains(over))) return at;
		}
		return undefined;
	}

	// ── Drawing ────────────────────────────────────────────────────────────────────────────────────────────────────

	#key(event: KeyboardEvent): void {
		if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) return;
		if (event.key === "Escape") {
			if (!this.#drawing && this.#open === undefined) return;
			event.preventDefault();
			// A dialog under the marks would close on it too.
			event.stopPropagation();
			if (this.#stroke !== undefined) this.#drop();
			else if (this.#drawing) this.draw(false);
			else this.#host.open(undefined);
			return;
		}
		const letter = event.key.toLowerCase();
		if ((event.metaKey || event.ctrlKey) && (letter === "z" || letter === "y")) {
			event.preventDefault();
			if (letter === "y" || event.shiftKey) this.#host.redo();
			else this.#host.undo();
			return;
		}
		if (!this.#drawing || event.metaKey || event.ctrlKey || event.altKey) return;
		const tool = ({ l: "lasso", r: "rect" } as const)[letter];
		if (tool === undefined) return;
		event.preventDefault();
		this.#host.tool(tool);
	}

	#drop(): void {
		this.#stroke = undefined;
		this.#live.removeAttribute("d");
	}

	#wheel(event: WheelEvent): void {
		if (!this.#drawing || this.#stroke !== undefined || this.ui.contains(event.target as Node)) return;
		for (let at = topAt(event.clientX, event.clientY, this.root) ?? null; at !== null; at = at.parentElement) {
			const { overflowY } = getComputedStyle(at);
			if (at.scrollHeight <= at.clientHeight || !/auto|scroll/.test(overflowY)) continue;
			at.scrollTop += event.deltaY;
			return;
		}
	}

	#begin(event: PointerEvent): void {
		// Never the close of a dialog the layer is in, nor a press on what is under it.
		event.stopPropagation();
		if (!this.#drawing || event.button !== 0 || event.target !== this.root) return;
		event.preventDefault();
		if (this.#editor !== undefined) {
			this.#editor.finish(true);
			return;
		}
		this.root.focus({ preventScroll: true });
		this.root.setPointerCapture(event.pointerId);
		const [x0, y0] = [event.clientX, event.clientY];
		const stroke = [x0, y0];
		this.#stroke = stroke;
		const tool = this.#tool;
		const off = new AbortController();
		const on = { signal: off.signal };
		const move = (moved: PointerEvent) => {
			if (this.#stroke !== stroke) return;
			if (tool === "rect") {
				const box = boxOf([x0, y0, moved.clientX, moved.clientY]);
				stroke.splice(2, stroke.length, moved.clientX, moved.clientY);
				this.#live.setAttribute("transform", `translate(${box.x} ${box.y})`);
				this.#live.setAttribute("d", rectPath(box.w, box.h, "live"));
				return;
			}
			const [x, y] = [moved.clientX, moved.clientY];
			if (Math.hypot(x - stroke.at(-2)!, y - stroke.at(-1)!) < 3) return;
			stroke.push(x, y);
			this.#live.removeAttribute("transform");
			this.#live.setAttribute("d", strokePath(stroke));
		};
		this.root.addEventListener("pointermove", move, on);
		this.root.addEventListener(
			"pointerup",
			() => {
				off.abort();
				if (this.#stroke === stroke) this.#finish(stroke, tool);
			},
			on,
		);
		this.root.addEventListener(
			"pointercancel",
			() => {
				off.abort();
				this.#drop();
			},
			on,
		);
	}

	#finish(stroke: readonly number[], tool: Tool): void {
		this.#stroke = undefined;
		const box = boxOf(stroke);
		if (box.w < 8 || box.h < 8) {
			this.#drop();
			return;
		}
		const under = this.#under(box, tool, stroke);
		if (under === undefined) {
			this.#drop();
			return;
		}
		const annotation: Annotation = {
			key: crypto.randomUUID(),
			n: 0,
			kind: tool,
			text: "",
			color: this.#color,
			done: false,
			label: null,
			points: tool === "rect" ? [] : normalized(stroke, box, POINTS_MAX),
			...under,
		};
		this.#write(box, annotation.color, "", (text, color) => {
			this.#drop();
			if (text !== undefined) this.#host.save({ ...annotation, text, color });
		});
	}

	/** What a mark at `box` is on: its element, its screen, and what the agent reads of them. */
	#under(
		box: Box,
		kind: Tool,
		stroke: readonly number[],
	): Pick<Annotation, "place" | "anchor" | "box" | "quote" | "element" | "hooks"> | undefined {
		const within =
			kind === "rect"
				? (x: number, y: number) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h
				: (x: number, y: number) => inside(stroke, x, y);
		const under = capture(box, within, this.root);
		if (under === undefined) return undefined;
		const { element } = under;
		const rect = element.getBoundingClientRect();
		return {
			place: placeOf(element, address()),
			anchor: anchorOf(element),
			box: { ...box, x: box.x - rect.x, y: box.y - rect.y, anchorW: rect.width || 1, anchorH: rect.height || 1 },
			quote: under.quote,
			element: under.described,
			hooks: under.hooks,
		};
	}

	/** A field in the hand's font beside `at`. `done` gets the words, or nothing when it was given up. */
	#write(
		at: Box,
		color: Color,
		text: string,
		done: (text: string | undefined, color: Color) => void,
		label: Annotation["label"] = null,
	): void {
		this.#editor?.finish(true);
		let picked = color;
		const area = el("textarea", styles.editor);
		area.dataset.color = color;
		area.maxLength = TEXT_MAX;
		area.placeholder = this.#host.words.write;
		area.setAttribute("aria-label", this.#host.words.write);
		area.value = text;
		area.rows = 1;
		const spot = put(at, label, LABEL_W, 70) ?? labelSpot(at, [], LABEL_W, 70);
		area.style.translate = `${spot.x}px ${spot.y}px`;
		const fit = () => {
			area.style.height = "auto";
			area.style.height = `${area.scrollHeight}px`;
		};
		const finish = (save: boolean) => {
			if (this.#editor?.area !== area) return;
			this.#editor = undefined;
			const words = area.value.trim();
			area.remove();
			done(save ? words : undefined, picked);
			for (const shown of this.#shown.values()) shown.label.hidden = false;
			if (this.#drawing) this.root.focus({ preventScroll: true });
		};
		this.#editor = {
			area,
			finish,
			paint: (next) => {
				picked = next;
				area.dataset.color = next;
			},
		};
		area.addEventListener("input", fit);
		area.addEventListener("keydown", (event) => {
			if (event.isComposing || (event.key !== "Escape" && (event.key !== "Enter" || event.shiftKey))) return;
			event.preventDefault();
			event.stopPropagation();
			finish(event.key === "Enter");
		});
		area.addEventListener("blur", () => {
			// A move of the layer into a dialog takes the focus for a moment.
			if (document.hasFocus() && area.isConnected) finish(true);
		});
		this.#labels.append(area);
		area.focus({ preventScroll: true });
		fit();
	}
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

function pathOf({ kind, key, points }: Annotation, { w, h }: Box): string {
	return kind === "rect" ? rectPath(w, h, key) : strokePath(points.map((value, i) => value * (i % 2 === 0 ? w : h)));
}

/** Where the person put a label, kept in the window. */
function put(at: Box, label: Annotation["label"], w: number, h: number): Box | undefined {
	if (label === null) return undefined;
	const x = clamp(at.x + label.x, 6, Math.max(6, innerWidth - w - 6));
	return { x, y: clamp(at.y + label.y, 6, Math.max(6, innerHeight - h - 6)), w, h };
}

/** A lasso's points in the window. */
function pointsAt(points: readonly number[], at: Box): number[] {
	return points.map((value, i) => (i % 2 === 0 ? at.x + value * at.w : at.y + value * at.h));
}

/** Beside a mark where there is room: right, left, below or above, and clear of the labels already there. */
function labelSpot(at: Box, taken: readonly Box[], w: number, h: number): Box {
	const width = Math.max(w, 60);
	// A little lower than the mark's middle, so that the arrow slants.
	const middle = at.y + at.h / 2 - h / 2 + 14;
	const spot =
		at.x + at.w + REACH + width < innerWidth
			? { x: at.x + at.w + REACH, y: middle }
			: at.x - REACH - width > 0
				? { x: at.x - REACH - width, y: middle }
				: { x: at.x + 14, y: at.y + at.h + REACH + h < innerHeight ? at.y + at.h + REACH : at.y - h - REACH };
	const x = clamp(spot.x, 6, Math.max(6, innerWidth - width - 6));
	let y = clamp(spot.y, 6, Math.max(6, innerHeight - h - 6));
	for (const other of [...taken].sort((a, b) => a.y - b.y))
		if (x < other.x + other.w && other.x < x + width && y < other.y + other.h && other.y < y + h)
			y = other.y + other.h + 4;
	return { x, y, w: width, h };
}
