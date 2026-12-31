// A composer part that draws nothing: it is where a plugin gets a way to insert into the message.

import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useRef } from "react";
import { addWriter, preferWriter, type Writer } from "./stage.ts";

export function ComposerLink({ insert, focus }: ComposerButtonProps) {
	const mark = useRef<HTMLSpanElement>(null);
	const latest = useRef({ insert, focus });
	latest.current = { insert, focus };
	useEffect(() => {
		const composer = mark.current?.closest("[data-composer]");
		const writer: Writer = {
			insert: (value) => latest.current.insert(value),
			focus: () => latest.current.focus(),
			shows: () => composer?.checkVisibility() ?? false,
		};
		const prefer = () => preferWriter(writer);
		composer?.addEventListener("focusin", prefer);
		const remove = addWriter(writer);
		return () => {
			composer?.removeEventListener("focusin", prefer);
			remove();
		};
	}, []);
	return <span hidden ref={mark} />;
}
