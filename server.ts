// Serves each person their annotations, and forgets them with a session or the person.

import { allow, constant, contribute, defineFacet, deny } from "@earendil-works/pi-roam/v1";
import { PersonsRemoved } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { Annotations, MOST } from "./contract.ts";
import { annotationsPlugin } from "./plugin.ts";
import { Hidden } from "./preferences.ts";
import { Store, serveStore } from "./store.ts";

export default defineFacet((host) => {
	serveStore(host);
	host.serve(
		Annotations,
		(_params, _principal, { person }, self) => {
			const store = self.get(Store, {});
			const mine = self.liveQuery(store.annotations.of, person, { first: MOST });
			return {
				annotations: self.derive([mine], ([{ rows }]) => rows),
				put: (annotation, ctx) => store.put({ person, annotation }, ctx),
				remove: ({ key }, ctx) => store.remove({ person, key }, ctx),
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "person" ? allow({ person: principal.person }) : NOT_PERSON),
		},
	);
	contribute(host, annotationsPlugin.id("look"), (self) => self.contribute(Preferences, [Hidden]));
	contribute(host, annotationsPlugin.id("forget"), (self) => {
		const store = self.get(Store, {});
		self.contribute(
			SessionRemoved,
			async (session, ctx) => void (await store.forgetWorkspace({ workspace: session }, ctx)),
		);
		self.contribute(
			PersonsRemoved,
			async (persons, ctx) => void (await store.forgetPersons({ persons: [...persons] }, ctx)),
		);
	});
});

const NOT_PERSON = deny("annotations: only a person has annotations");
