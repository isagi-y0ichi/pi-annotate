// The parts that need no page: shapes, addresses, the panel's order and what the agent reads.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Annotation } from "../contract.ts";
import { subjectOf } from "../contract.ts";
import { groupsOf, stepFrom } from "../groups.ts";
import { changed, EMPTY, redone, undone } from "../history.ts";
import { isAt, partsOf, wayTo, workspaceOf } from "../places.ts";
import { arrowPath, boxOf, inside, nearestOn, normalized, sidesOf } from "../shape.ts";
import { agentText } from "../worker.ts";
import { MARK } from "./mark.ts";

const at = (key: string, n: number, id: string, more: Partial<Annotation> = {}): Annotation => ({
	...MARK,
	key,
	n,
	place: { ...MARK.place, id, title: id },
	...more,
});

it("knows what is inside a lasso, and keeps its shape in fewer points", () => {
	const ring = Array.from({ length: 200 }, (_, i) => [50 + 40 * Math.cos(i / 32), 50 + 20 * Math.sin(i / 32)]).flat();
	assert.ok(inside(ring, 50, 50));
	assert.ok(!inside(ring, 85, 68), "in its box, outside its line");
	const kept = normalized(ring, boxOf(ring), 60);
	assert.ok(kept.length <= 120 && kept.length > 100);
	assert.ok(kept.every((value) => value >= 0 && value <= 1));
});

it("tells screens apart by their address, whatever panes are open", () => {
	const page = "/w/pi/a/s1";
	assert.deepEqual(partsOf(`${page}/-/files/x?app=pi.coding.app&modal=pi.chrome.me/keys`), {
		page,
		modal: "pi.chrome.me/keys",
	});
	assert.equal(workspaceOf("/w/pi/a/s1/settings"), "s1");
	assert.ok(isAt(MARK.place, `${page}/-/files?app=x`));
	assert.ok(!isAt(MARK.place, "/w/pi/a/s2?app=x"));
	const settings = { ...MARK.place, scope: "modal", id: "pi.chrome.me/keys" } as const;
	assert.ok(isAt(settings, "/w/pi/a/s2?app=x&modal=pi.chrome.me/keys"), "over any page");
	assert.ok(!isAt(settings, "/w/pi/a/s2?app=x&modal=pi.chrome.me/notes"));
	assert.ok(!isAt(settings, "/w/pi/a/s2?app=x"));
	assert.equal(wayTo(settings, "/w/pi/a/s2?app=x"), "/w/pi/a/s2?app=x&modal=pi.chrome.me/keys");
	assert.equal(wayTo(settings, "/w/pi/a/s2?modal=other"), "/w/pi/a/s2?modal=pi.chrome.me/keys");
	assert.equal(wayTo(MARK.place, "/w/pi/a/s2"), MARK.place.address);
});

it("lists this screen first, and steps over all open ones round the ends", () => {
	const all = [at("a", 1, "x"), at("b", 2, "here"), at("c", 3, "x"), at("d", 4, "here", { done: true })];
	const groups = groupsOf(all, new Set(["b", "d"]), "");
	assert.deepEqual(
		groups.map(({ kind, items }) => [kind, items.map(({ key }) => key).join("")]),
		[
			["here", "b"],
			["elsewhere", "ac"],
			["done", "d"],
		],
	);
	assert.equal(stepFrom(groups, undefined, 1)?.key, "b");
	assert.equal(stepFrom(groups, "c", 1)?.key, "b");
	assert.equal(stepFrom(groups, "b", -1)?.key, "c");
	assert.deepEqual(
		groupsOf(all, new Set(), "@3").flatMap(({ items }) => items.map(({ key }) => key)),
		["c"],
	);
});

it("tells the agent what was written, where, and the text inside", () => {
	const text = agentText(subjectOf(MARK));
	assert.match(
		text,
		/@1.*lasso[\s\S]*Make this tighter[\s\S]*Consumer lag[\s\S]*data-row-key[\s\S]*"""\nHello there\n"""/,
	);
});

it("takes changes back and does them again, until another is made", () => {
	const later = { ...MARK, text: "Later" };
	const history = changed(changed(EMPTY, { before: undefined, after: MARK }), { before: MARK, after: later });
	const [back, change] = undone(history)!;
	assert.equal(change.after, MARK);
	const [start, removal] = undone(back)!;
	assert.deepEqual(removal, { before: MARK, after: undefined });
	assert.equal(undone(start), undefined);
	assert.equal(redone(start)![1].after, MARK);
	assert.equal(redone(changed(start, { before: undefined, after: later })), undefined);
});

it("points an arrow from the words to a dot on the line, unless they touch", () => {
	const mark = { x: 100, y: 100, w: 200, h: 60 };
	const right = { x: 350, y: 120, w: 80, h: 20 };
	const dot = nearestOn(sidesOf(mark), right);
	assert.equal(dot[0], 300, "on the side that faces them");
	assert.ok(dot[1] >= 120 && dot[1] <= 140);
	assert.equal(nearestOn(sidesOf(mark), { x: 180, y: 220, w: 40, h: 20 })[1], 160);
	const [x, y] = arrowPath(right, dot, 9, "k").slice(1).split("Q")[0]!.split(" ").map(Number);
	assert.ok(Math.abs(x! - 346) < 1 && y! >= 119 && y! <= 141, `starts at the words: ${x} ${y}`);
	assert.equal(arrowPath(right, dot, 9, "k"), arrowPath(right, dot, 9, "k"), "the same each time");
	assert.equal(arrowPath({ ...right, x: 312 }, dot, 9, "k"), "");
});
