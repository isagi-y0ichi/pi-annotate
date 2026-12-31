// A store the first version wrote, opened by this one.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	createHost,
	defineFacet,
	type Facet,
	type Host,
	int,
	method,
	obj,
	openStore,
	PersonId,
	type PiRoamPrincipal,
	Server,
	sqliteBackend,
} from "@earendil-works/pi-roam/v1";
import { callerKey, openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { AnnotationV1 } from "../old-shapes.ts";
import { annotationsPlugin } from "../plugin.ts";
import { RowsV1, Store, serveStore } from "../store.ts";
import { MARK } from "./mark.ts";

const Old = annotationsPlugin.local("store", {
	version: 1,
	params: {},
	members: { put: method(obj({ person: PersonId, annotation: AnnotationV1 }), int()) },
});
const oldFacet = defineFacet((host) => {
	host.serve(Old, (_params, self) => {
		const rows = self.table(RowsV1);
		return {
			put: ({ person, annotation }, ctx) =>
				self.tx(async (tx) => {
					tx.put(rows, { person, key: annotation.key, workspace: "s1", annotation });
					return 1;
				}, ctx),
		};
	});
});

async function on(
	path: string,
	facet: Facet<PiRoamPrincipal>,
	work: (host: Host<PiRoamPrincipal>) => Promise<void>,
): Promise<void> {
	const store = await openStore(sqliteBackend(await openNodeSqliteDatabase(path)), context);
	const host = createHost<PiRoamPrincipal>({
		address: Server(),
		principal: { kind: "server" },
		principalKey: callerKey,
		store,
		onError: (error) => assert.fail(error.kind),
	});
	try {
		await host.load([{ name: "annotations", facet }], context);
		await work(host);
	} finally {
		await host.close(context);
		await store.close(context);
	}
}

it("reads the marks version 1 stored, their words beside them", async () => {
	const path = join(await mkdtemp(join(tmpdir(), "annotations-store-")), "store.db");
	const person = "p1" as PersonId;
	const { label: _label, ...annotation } = MARK;
	await on(path, oldFacet, (host) =>
		host.root(async (ctx) => void (await (await ctx.get(Old, {})).put({ person, annotation }, ctx)), context),
	);
	await on(path, defineFacet(serveStore), (host) =>
		host.root(async (ctx) => {
			const page = await (await ctx.get(Store, {})).annotations.of.page(person, 10, ctx);
			assert.deepEqual(page.items, [MARK]);
		}, context),
	);
});
