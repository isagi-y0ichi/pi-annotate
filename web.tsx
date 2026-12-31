// The annotations on the page: over everything for the page's life, and as mentions in the composer.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { command, DrawIcon, pageHold } from "@earendil-works/pi-roam/v1/web";
import { mentionType } from "@earendil-works/pi-roam/v1/web/mentions";
import { composerPart, SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { AnnotationsHold } from "./annotations-hold.tsx";
import { Annotate, HideAll, OpenPanel, RedoMark, UndoMark } from "./commands.ts";
import { ComposerLink } from "./composer-link.tsx";
import { AnnotationMention } from "./contract.ts";
import { AnnotationsPane } from "./contract.web.ts";
import { AnnotationChip, AnnotationSource } from "./mention.tsx";
import { messages } from "./messages.ts";
import { AnnotationsPaneView } from "./pane.tsx";
import { annotationsPlugin } from "./plugin.ts";
import { overlayNow } from "./stage.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	for (const one of [Annotate, OpenPanel, HideAll, UndoMark, RedoMark]) command(self, one);
	pageHold(self, AnnotationsHold);
	composerPart(self, { slot: "controls", part: annotationsPlugin.id("link"), component: ComposerLink });
	self.contribute(SessionParts, [
		sidePart({
			token: AnnotationsPane,
			title: messages.message("annotations"),
			icon: DrawIcon,
			component: AnnotationsPaneView,
		}),
	]);
	mentionType(self, AnnotationMention, {
		title: messages.message("annotations"),
		icon: DrawIcon,
		source: AnnotationSource,
		chip: AnnotationChip,
		open: ({ key }) => ({ kind: "side", show: () => void overlayNow()?.go(key) }),
	});
});
