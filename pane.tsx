// The list of annotations as a pane of a session, beside the chat.

import { useSyncExternalStore } from "react";
import { Panel } from "./panel.tsx";
import { onView, viewNow } from "./stage.ts";

export function AnnotationsPaneView() {
	const view = useSyncExternalStore(onView, viewNow);
	return view === undefined ? null : <Panel view={view} />;
}
