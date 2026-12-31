// The registry on the server: each person's own, numbered once for good.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import {
	owner,
	type PagePerson,
	person,
	type TestServer,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { type Annotation, Annotations } from "../contract.ts";
import { installed } from "./chat.ts";
import { MARK } from "./mark.ts";

let t: TestServer;
let ann: PagePerson;
beforeEach(async () => {
	t = await testServer({ plugins: [await installed()] }, context);
	ann = await owner(t, context);
});
afterEach(() => t?.close(context));

const NEW: Annotation = { ...MARK, n: 0 };
async function act(who: PagePerson, put: readonly Annotation[], remove: readonly string[] = []): Promise<void> {
	await (await t.client(who, context)).root(async (ctx) => {
		const mine = await ctx.get(Annotations, {});
		for (const annotation of put) await mine.put(annotation, ctx);
		for (const key of remove) await mine.remove({ key }, ctx);
	}, context);
}
const numbers = async (who: PagePerson, count: number) =>
	(await t.client(who, context)).root(async (ctx) => {
		const mine = await ctx.get(Annotations, {});
		const all = await until(mine.annotations, (now) => now.length === count, within("the annotations", ctx));
		return Object.fromEntries(all.map(({ key, n }) => [key, n]));
	}, context);

it("numbers annotations for each person after the highest there is, and from 1 again with none left", async () => {
	const bob = await person(t, { name: "Bob" }, context);
	await act(ann, [
		{ ...NEW, key: "a" },
		{ ...NEW, key: "b" },
		{ ...NEW, key: "c" },
	]);
	assert.deepEqual(await numbers(ann, 3), { a: 1, b: 2, c: 3 });
	assert.deepEqual(await numbers(bob, 0), {});
	await act(ann, [], ["b"]);
	// The deletion undone: its own number, still free.
	await act(ann, [{ ...NEW, key: "b", n: 2 }]);
	assert.deepEqual(await numbers(ann, 3), { a: 1, b: 2, c: 3 });
	await act(ann, [{ ...NEW, key: "d" }], ["c"]);
	await act(ann, [{ ...NEW, key: "a", done: true }]);
	assert.deepEqual(await numbers(ann, 3), { a: 1, b: 2, d: 4 }, "a change keeps its number");
	await act(ann, [], ["a", "b", "d"]);
	await act(ann, [{ ...NEW, key: "e" }]);
	assert.deepEqual(await numbers(ann, 1), { e: 1 });
	// Undone after its number went to another.
	await act(ann, [{ ...NEW, key: "a", n: 1 }]);
	assert.deepEqual(await numbers(ann, 2), { e: 1, a: 2 });
	await act(bob, [{ ...NEW, key: "a" }]);
	assert.deepEqual(await numbers(bob, 1), { a: 1 });
});
