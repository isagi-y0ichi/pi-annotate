// The store of annotations: its tables through the versions, and the object that keeps them.

import {
	arr,
	eq,
	evolveTable,
	type FacetHost,
	inArray,
	int,
	invalid,
	json,
	method,
	obj,
	PersonId,
	type PiRoamPrincipal,
	queries,
	query,
	str,
} from "@earendil-works/pi-roam/v1";
import { Annotation, MOST } from "./contract.ts";
import { AnnotationV1 } from "./old-shapes.ts";
import { annotationsPlugin } from "./plugin.ts";

export const RowsV1 = annotationsPlugin.table("annotations", {
	version: 1,
	columns: { person: PersonId, key: str(), workspace: str(), annotation: json(AnnotationV1, { version: 1 }) },
	key: ["person", "key"],
});

/** Version 2: words can be put anywhere (`label`). */
const Rows = evolveTable(RowsV1, (t) =>
	t.json(
		"annotation",
		json(Annotation, { version: 2, migrate: (old) => ({ ...(old as AnnotationV1), label: null }) }),
	),
);

/** Numbers given by versions before 0.3; no longer written, kept declared since stores hold it. */
const Counts = annotationsPlugin.table("counts", {
	version: 1,
	columns: { person: PersonId, last: int() },
	key: ["person"],
});

export const Store = annotationsPlugin.local("store", {
	version: 2,
	params: {},
	members: {
		annotations: queries(Annotation, { of: PersonId }),
		put: method(obj({ person: PersonId, annotation: Annotation })),
		remove: method(obj({ person: PersonId, key: str() })),
		forgetWorkspace: method(obj({ workspace: str() })),
		forgetPersons: method(obj({ persons: arr(PersonId) })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const rows = self.table(Rows);
		const counts = self.table(Counts);
		const mine = (person: PersonId) => query(Rows).where((row) => eq(row.person, person));
		return {
			annotations: self.queries(rows, { map: ({ annotation }) => annotation }, { of: mine }),
			put: ({ person, annotation }, ctx) =>
				self.tx(async (tx) => {
					const { key } = annotation;
					const kept = await tx.get(rows, { person, key });
					let n = kept?.annotation.n;
					if (n === undefined) {
						const others = (await tx.page(rows, mine(person), MOST)).items.map((row) => row.annotation.n);
						if (others.length >= MOST) throw invalid("args", `annotations: at most ${MOST}`);
						// One after the highest there is: with none left it starts at 1 again. A deletion undone gets its own
						// number back unless another has it by now.
						const free = annotation.n > 0 && !others.includes(annotation.n);
						n = free ? annotation.n : Math.max(0, ...others) + 1;
					}
					tx.put(rows, { person, key, workspace: annotation.place.workspace, annotation: { ...annotation, n } });
					return null;
				}, ctx),
			remove: (key, ctx) =>
				self.tx(async (tx) => {
					tx.delete(rows, key);
					return null;
				}, ctx),
			forgetWorkspace: ({ workspace }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(rows, (row) => eq(row.workspace, workspace));
					return null;
				}, ctx),
			forgetPersons: ({ persons }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(rows, (row) => inArray(row.person, persons));
					tx.deleteWhere(counts, (row) => inArray(row.person, persons));
					return null;
				}, ctx),
		};
	});
}
