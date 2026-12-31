// Annotations on a real page beside a real session. Each case has its own server, so the file takes a while.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Annotations } from "../contract.ts";
import { type Chat, type Mouse, mouseOf, openChat } from "./chat.ts";
import { MARK } from "./mark.ts";

const SHOTS = process.env.SHOTS;
let chat: Chat;
let mouse: Mouse;
afterEach(async () => {
	const seen = [...chat.page.browser.errors];
	await chat.page.close(context);
	assert.deepEqual(seen, [], "the page's errors");
});
const start = async (...how: Parameters<typeof openChat>) => {
	chat = await openChat(...how);
	mouse = mouseOf(chat);
	await until(`document.querySelector("[data-annotate]:not([disabled])")`);
};
const ask = <T>(expression: string) => chat.page.browser.evaluate<T>(expression);
const until = (expression: string) => chat.page.browser.wait(expression);
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const shot = async (name: string) => SHOTS !== undefined && chat.page.browser.screenshot(`${SHOTS}/${name}.png`);
type Box = { x: number; y: number; width: number; height: number };
const boxOf = (element: string) =>
	ask<Box>(
		`(() => { const { x, y, width, height } = (${element}).getBoundingClientRect(); return { x, y, width, height }; })()`,
	);

const BADGES = `[...document.querySelectorAll("[data-annotation]")].filter((badge) => badge.checkVisibility())`;
const showing = (count: number) => until(`${BADGES}.length === ${count}`);
const paragraph = (words: string) =>
	`[...document.querySelectorAll("[data-transcript-scroller] p")].find((p) => p.textContent.includes(${JSON.stringify(words)}))`;
const settingsLink = `[...document.querySelectorAll("[role='dialog'] nav a")]`;

/** Draws round a box with the mouse, a little outside it, and writes. */
async function lasso({ x, y, width, height }: Box, words: string): Promise<void> {
	const send = (type: string, px: number, py: number) =>
		chat.page.browser.call("Input.dispatchMouseEvent", {
			type,
			x: px,
			y: py,
			button: "left",
			buttons: 1,
			clickCount: 1,
		});
	const at = (i: number): [number, number] => {
		const angle = (i / 40) * Math.PI * 2 - 2;
		return [
			x + width / 2 + (width / 2 + 14) * Math.cos(angle) * 1.12,
			y + height / 2 + (height / 2 + 8) * Math.sin(angle) * 1.25,
		];
	};
	await send("mousePressed", ...at(0));
	for (let i = 1; i <= 41; i++) await send("mouseMoved", ...at(i));
	await send("mouseReleased", ...at(41));
	await until(`document.activeElement?.tagName === "TEXTAREA"`);
	await mouse.type(words);
}

async function annotate(element: string, words: string): Promise<void> {
	await chat.page.browser.click("[data-annotate]");
	await until(`document.querySelector("[data-annotations-bar]")`);
	await lasso(await boxOf(element), words);
	await mouse.key("Enter");
	await until(`document.activeElement?.tagName !== "TEXTAREA"`);
	await mouse.key("Escape");
	await until(`!document.querySelector("[data-annotations-bar]")`);
}

it("sticks to a message while the chat scrolls, over a reload, and leaves with its page", async () => {
	await start();
	await ask(`${paragraph("retry topic after")}.scrollIntoView({ block: "center" })`);
	await pause(300);
	await annotate(paragraph("retry topic after"), "Shorter, and bold the topic names");
	await showing(1);
	await shot("message");
	const gap = async () => {
		const badge = await boxOf(`${BADGES}[0]`);
		return badge.y - (await boxOf(paragraph("retry topic after"))).y;
	};
	const before = await gap();
	await ask(`document.querySelector("[data-transcript-scroller]").scrollBy(0, 60)`);
	await pause(300);
	assert.ok(Math.abs((await gap()) - before) < 2, "moves with it");
	await chat.page.open(chat.path);
	await until(paragraph("retry topic after"));
	await ask(`${paragraph("retry topic after")}.scrollIntoView({ block: "center" })`);
	await showing(1);
	await pause(300);
	assert.ok(Math.abs((await gap()) - before) < 2, "again after a reload");
	await ask(`document.querySelector("[data-transcript-scroller]").scrollTo(0, 1e6)`);
	await chat.page.open(chat.path.replace(/\/[^/?]+\?/, "?"));
	await pause(1500);
	assert.equal(await ask(`${BADGES}.length`), 0, "not on another page");
});

it("keeps marks on the settings: gone when they close, back when they open, and gone to from the panel", async () => {
	await start();
	const open = `${chat.path}&modal=pi.chrome.me`;
	await chat.page.open(open);
	await until(`${settingsLink}.length > 3`);
	await until(`document.querySelector("[data-annotate]:not([disabled])")`);
	await pause(500);
	await ask(`${settingsLink}[2].click()`);
	await pause(500);
	// The bar's button is under the dialog: by its key, as a person would.
	await key("a", 65, 12);
	await until(`document.querySelector("[data-annotations-bar]")`);
	await lasso(await boxOf(`${settingsLink}[2]`), "Needs its own icon");
	await shot("settings-writing");
	await mouse.key("Enter");
	await until(`document.activeElement?.tagName !== "TEXTAREA"`);
	await showing(1);
	assert.ok(await ask(`${settingsLink}.length > 3`), "drawing leaves the settings open");
	await mouse.key("Escape");
	await until(`!document.querySelector("[data-annotations-bar]")`);
	assert.ok(await ask(`${settingsLink}.length > 3`), "Escape ends only the drawing");
	await shot("settings");
	await mouse.key("Escape");
	await until(`${settingsLink}.length === 0`);
	await showing(0);
	await chat.page.browser.click("[data-annotations-open]");
	await until(`document.querySelector("[data-annotations-panel] li")`);
	await shot("panel-elsewhere");
	await ask(`document.querySelector("[data-annotations-panel] li button").click()`);
	await until(`${settingsLink}.length > 3`);
	await showing(1);
	await pause(1200);
	await shot("settings-again");
});

it("goes into the message by its number, and the agent reads it", async () => {
	await start(undefined, "dark");
	await ask(`${paragraph("parked account IDs")}.scrollIntoView({ block: "center" })`);
	await pause(300);
	await annotate(paragraph("parked account IDs"), "Show this as a table");
	await showing(1);
	await chat.page.browser.click("[data-annotations-open]");
	await until(`document.querySelector("[data-annotations-panel] footer button:not([disabled])")`);
	await shot("panel-dark");
	await ask(`document.querySelector("[data-annotations-panel] footer button").click()`);
	await until(`document.querySelector("[data-composer]").textContent.includes("@1")`);
	await showing(0);
	await until(`document.querySelector("[data-annotations-panel] [aria-label='Reopen']")`);
	await mouse.type("do it");
	await shot("chip");
	await mouse.key("Enter");
	// The stored input tells how long the block the agent read was, not its words.
	assert.ok(await chat.sent(`"label":"1","at":0`), "sent as a mention");
	assert.ok(await chat.sent(`"outcome":"expanded"`), "expanded for the agent");
	assert.ok(await chat.sent("Keep a small table of parked account IDs."), "with the text inside the mark");
});

it("leaves the screen once referenced, also when it was the one gone to, and comes back when reopened", async () => {
	await start();
	const tool = (label: string) => `document.querySelector("[data-annotations-panel] li [aria-label='${label}']")`;
	await ask(`${paragraph("parked account IDs")}.scrollIntoView({ block: "center" })`);
	await pause(300);
	await annotate(paragraph("parked account IDs"), "Show this as a table");
	await showing(1);
	await chat.page.browser.click("[data-annotations-open]");
	await until(tool("Reference in the message"));
	await ask(`document.querySelector("[data-annotations-panel] li button").click()`);
	await until(`document.querySelector("[data-annotations-panel] [aria-current='true']")`);
	await pause(1200);
	await ask(`${tool("Reference in the message")}.click()`);
	await until(`document.querySelector("[data-composer]").textContent.includes("@1")`);
	await showing(0);
	await pause(1200);
	await showing(0);
	await until(tool("Reopen"));
	await ask(`${tool("Reopen")}.click()`);
	await showing(1);
});

it("shows a mark on the sidebar on every page, and deletes, undoes and finishes it", async () => {
	await start();
	const row = `[...document.querySelectorAll("[data-coding-rail] a")].find((a) => a.textContent.includes("Consumer lag"))`;
	await annotate(row, "Too tight");
	await showing(1);
	await shot("sidebar");
	await chat.page.open(chat.path.replace(/\/[^/?]+\?/, "?"));
	await until(row);
	await showing(1);
	await ask(`${BADGES}[0].click()`);
	const tool = (label: string) =>
		`[...document.querySelectorAll("[data-annotations-layer] button")].find((b) => b.ariaLabel === "${label}" && b.checkVisibility())`;
	await until(tool("Delete"));
	await pause(200);
	await shot("tools");
	await ask(`${tool("Delete")}.click()`);
	await showing(0);
	await until(`document.querySelector("[data-annotations-layer] output button")`);
	await ask(`document.querySelector("[data-annotations-layer] output button").click()`);
	await showing(1);
	assert.equal(await ask(`${BADGES}[0].textContent`), "1", "its own number again");
	await ask(`${BADGES}[0].click()`);
	await until(tool("Mark as done"));
	await ask(`${tool("Mark as done")}.click()`);
	await showing(0);
});

it("is found by its number after @", async () => {
	await start();
	await ask(`${paragraph("retry topic after")}.scrollIntoView({ block: "center" })`);
	await pause(300);
	await annotate(paragraph("retry topic after"), "Shorter");
	await showing(1);
	const box = await boxOf(`document.querySelector("[data-composer]")`);
	await mouse.click(box.x + 40, box.y + 20);
	await mouse.type("@1");
	await until(`document.querySelector("[data-suggestions]")?.textContent.includes("Shorter")`);
	await shot("suggest");
	await mouse.key("Enter");
	await until(`document.querySelector("[data-composer]").textContent.includes("@1 Shorter")`);
});

const at = (n: number) => boxOf(`${BADGES}[${n}]`);
const middle = ({ x, y, width, height }: Box): [number, number] => [x + width / 2, y + height / 2];
const button = (label: string) =>
	`[...document.querySelectorAll("[data-annotations-layer] button")].find((b) => b.ariaLabel === "${label}" && b.checkVisibility())`;

it("moves a mark, its words, the panel and the bar, and undoes and redoes", async () => {
	await start();
	await annotate(paragraph("That fits. The batch"), "Move me");
	await showing(1);
	const label = `[...document.querySelectorAll("[data-annotations-layer] div")].find((d) => d.textContent === "Move me" && d.children.length === 0)`;
	const words = middle(await boxOf(label));
	await mouse.drag(words, [words[0] + 200, words[1] + 90]);
	await pause(400);
	const put = middle(await boxOf(label));
	assert.ok(Math.abs(put[0] - words[0] - 200) < 3 && Math.abs(put[1] - words[1] - 90) < 3, `words at ${put}`);
	const from = middle(await at(0));
	const to = await boxOf(paragraph("Keep a small table"));
	const first = await boxOf(paragraph("That fits. The batch"));
	await mouse.drag(from, [from[0], from[1] + to.y - first.y]);
	await pause(400);
	const moved = middle(await at(0));
	assert.ok(Math.abs(moved[1] - from[1] - to.y + first.y) < 3, `mark at ${moved}`);
	const stayed = middle(await boxOf(label));
	assert.ok(Math.abs(stayed[1] - put[1] - to.y + first.y) < 3, "its words go along");
	await shot("moved");
	// What it is on now is what the agent will read.
	await chat.page.browser.click("[data-annotations-open]");
	await until(`document.querySelector("[data-annotations-panel] li")?.textContent.includes("parked account IDs")`);
	const y = async () => Math.round(middle(await at(0))[1]);
	const near = (one: number, other: number, what: string) =>
		assert.ok(Math.abs(one - other) < 3, `${what}: ${one}, ${other}`);
	await ask(`${button("Undo annotation change")}.click()`);
	await pause(500);
	near(await y(), from[1], "the move undone");
	// ⌘Z on the panel does the same.
	await ask(`${button("Undo annotation change")}.focus()`);
	await key("z", 90, 4);
	await pause(400);
	await ask(`${button("Undo annotation change")}?.click()`);
	await showing(0);
	for (let i = 0; i < 3; i++) {
		await ask(`${button("Redo annotation change")}?.click()`);
		await pause(300);
	}
	await showing(1);
	near(await y(), moved[1], "all done again");
	assert.equal(await ask(`${BADGES}[0].textContent`), "1");
	// The panel, by its head; where it was put after a reload too.
	const panel = `document.querySelector("[data-annotations-panel]")`;
	const box = await boxOf(panel);
	await mouse.drag([box.x + 40, box.y + 18], [box.x - 300, box.y + 218]);
	await pause(200);
	near((await boxOf(panel)).x, box.x - 340, "panel across");
	near((await boxOf(panel)).y, box.y + 200, "panel down");
	await ask(`${button("Annotate the screen")}.click()`);
	await until(`document.querySelector("[data-annotations-bar]")`);
	const bar = `document.querySelector("[data-annotations-bar]")`;
	const low = await boxOf(bar);
	await mouse.drag([low.x + 3, low.y + 20], [low.x + 53, low.y - 380]);
	await pause(200);
	near((await boxOf(bar)).y, low.y - 400, "bar up");
	await shot("panel-moved");
	await chat.page.open(chat.path);
	await until(`document.querySelector("[data-annotate]:not([disabled])")`);
	await chat.page.browser.click("[data-annotations-open]");
	near((await boxOf(panel)).x, box.x - 340, "panel after a reload");
});

it("is a pane of the session too", async () => {
	await start();
	await annotate(paragraph("That fits. The batch"), "In the pane");
	await chat.page.browser.click("[data-coding-add]");
	await until(`document.querySelector("[data-coding-add-item='isagi.annotations.pane']")`);
	await pause(300);
	await shot("add-menu");
	await chat.page.browser.click("[data-coding-add-item='isagi.annotations.pane']");
	await until(`document.querySelector("main [data-annotations-list] li")?.textContent.includes("In the pane")`);
	await pause(300);
	await shot("pane");
});

it("follows a layout that shifts without a word", async () => {
	await start();
	await annotate(`document.querySelector("[data-coding-item] [data-coding-more]")`, "Drifts");
	await showing(1);
	const gap = `(() => { const a = ${BADGES}[0].getBoundingClientRect(); const b = document.querySelector("[data-coding-item] [data-coding-more]").getBoundingClientRect(); return [a.x - b.x, a.y - b.y]; })()`;
	await pause(700);
	const before = await ask<[number, number]>(gap);
	const row = await ask<number>(
		`document.querySelector("[data-coding-item] [data-coding-more]").getBoundingClientRect().y`,
	);
	// A style sheet that comes late: nothing in the page's body changes.
	await ask(`(() => {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync("[data-coding-rail] { padding-top: 47px !important }");
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
	})()`);
	await pause(400);
	const now = await ask<number>(
		`document.querySelector("[data-coding-item] [data-coding-more]").getBoundingClientRect().y`,
	);
	assert.ok(now - row > 20, "the row did move");
	const after = await ask<[number, number]>(gap);
	assert.ok(Math.abs(after[0] - before[0]) < 1 && Math.abs(after[1] - before[1]) < 1, `${before} then ${after}`);
});

it("paints the mark being written on, and the one that is open", async () => {
	await start();
	const color = `${BADGES}[0].dataset.color`;
	const swatch = (name: string) => `document.querySelector("[aria-label='Colour: ${name}']")`;
	await chat.page.browser.click("[data-annotate]");
	await until(`document.querySelector("[data-annotations-bar]")`);
	await lasso(await boxOf(paragraph("That fits. The batch")), "Red at first");
	await mouse.click(...middle(await boxOf(swatch("green"))));
	assert.equal(await ask(`document.activeElement?.tagName`), "TEXTAREA", "still writing");
	await mouse.key("Enter");
	await showing(1);
	assert.equal(await ask(color), "green");
	await ask(`${BADGES}[0].click()`);
	await until(button("Delete"));
	await mouse.click(...middle(await boxOf(swatch("blue"))));
	await until(`${color} === "blue"`);
});

it("shows nothing and steps nowhere while hidden, and turns pages of a long list", async () => {
	await start();
	await (await chat.page.server.client(chat.page.as, context)).root(async (ctx) => {
		const mine = await ctx.get(Annotations, {});
		for (let i = 1; i <= 45; i++) await mine.put({ ...MARK, key: `k${i}`, n: 0, text: `Mark ${i}` }, ctx);
	}, context);
	await annotate(paragraph("That fits. The batch"), "Here");
	await showing(1);
	await chat.page.browser.click("[data-annotations-open]");
	const rows = `[...document.querySelectorAll("[data-annotations-panel] li")]`;
	await until(`${rows}.length === 20`);
	assert.ok(await ask(`document.querySelector("[data-annotations-panel]").textContent.includes("1–20 of 46")`));
	await shot("pages");
	await ask(`${button("Next page")}.click()`);
	await ask(`${button("Next page")}.click()`);
	await until(`${rows}.length === 6`);
	assert.equal(await ask(`${button("Next page")}.disabled`), true);
	// Stepping turns to the page of the one gone to.
	await ask(`${button("Next annotation")}.click()`);
	await until(`${rows}.length === 20 && ${rows}[0].textContent.includes("Here")`);
	await ask(`${button("Hide annotations")}.click()`);
	await showing(0);
	assert.equal(await ask(`${button("Next annotation")}.disabled && ${button("Previous annotation")}.disabled`), true);
	await ask(`document.querySelector("[data-annotations-panel] input").focus()`);
	await chat.page.browser.call("Input.dispatchKeyEvent", {
		type: "rawKeyDown",
		key: "ArrowDown",
		code: "ArrowDown",
		windowsVirtualKeyCode: 40,
	});
	await pause(600);
	assert.equal(await ask(`${BADGES}.length`), 0, "the arrow key shows none");
	await shot("hidden");
	await ask(`${button("Show annotations")}.click()`);
	await showing(1);
});

async function key(name: string, code: number, modifiers: number): Promise<void> {
	const press = { key: name, code: `Key${name.toUpperCase()}`, windowsVirtualKeyCode: code, modifiers };
	await chat.page.browser.call("Input.dispatchKeyEvent", { type: "rawKeyDown", ...press });
	await chat.page.browser.call("Input.dispatchKeyEvent", { type: "keyUp", ...press });
}
