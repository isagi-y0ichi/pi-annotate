// The plugin's commands in ⌘K.

import {
	type Command,
	DrawIcon,
	RedoIcon,
	UndoIcon,
	ViewAgendaIcon,
	VisibilityOffIcon,
} from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { annotationsPlugin } from "./plugin.ts";

export const Annotate: Command = {
	id: annotationsPlugin.id("annotate"),
	title: messages.message("annotate"),
	icon: DrawIcon,
	keys: ["mod+shift+a"],
};

export const OpenPanel: Command = {
	id: annotationsPlugin.id("panel"),
	title: messages.message("openPanel"),
	icon: ViewAgendaIcon,
};

export const HideAll: Command = {
	id: annotationsPlugin.id("hide"),
	title: messages.message("hideOrShow"),
	icon: VisibilityOffIcon,
};

// No keys of their own: ⌘Z belongs to the field written in. On a mark, the panel or while drawing it is these.
export const UndoMark: Command = {
	id: annotationsPlugin.id("undo"),
	title: messages.message("undoMark"),
	icon: UndoIcon,
};
export const RedoMark: Command = {
	id: annotationsPlugin.id("redo"),
	title: messages.message("redoMark"),
	icon: RedoIcon,
};
