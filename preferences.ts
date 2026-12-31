import { bool } from "@earendil-works/pi-roam/v1";
import { annotationsPlugin } from "./plugin.ts";

/** All marks put away: they stay in the panel, and come back when one is gone to or made. */
export const Hidden = annotationsPlugin.preference<boolean>("hidden", { version: 1, schema: bool(), default: false });
