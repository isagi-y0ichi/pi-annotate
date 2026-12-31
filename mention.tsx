// An annotation in a message: found by typing `@` and its number, drawn as a chip; a press goes to the mark.

import { Mention } from "@earendil-works/elanor-react";
import { rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import type { ChipProps, SourceProps } from "@earendil-works/pi-roam/v1/web/mentions";
import { useEffect } from "react";
import styles from "./annotations.module.css";
import { type Annotation, AnnotationMention, type AnnotationSubject, Annotations, subjectOf } from "./contract.ts";

const READ = ["annotations"] as const;
const MOST_SHOWN = 20;

export function chipOf(annotation: Annotation) {
	return {
		kind: "mention" as const,
		id: crypto.randomUUID(),
		label: String(annotation.n),
		type: AnnotationMention.name,
		subject: subjectOf(annotation),
	};
}

export function AnnotationSource({ query, base, purpose, report }: SourceProps<AnnotationSubject>) {
	const wanted = base && purpose === "insert";
	const hold = useHeld(Annotations, wanted ? {} : undefined, READ);
	const annotations = hold.kind === "ready" ? hold.held.data.annotations : undefined;
	useEffect(() => {
		if (!wanted || hold.kind === "failed") return report({ query, items: [], done: true });
		if (annotations === undefined) return report({ query, items: [], done: false });
		const items = annotations
			.filter(({ done }) => !done)
			.map((annotation) => ({
				key: annotation.key,
				subject: subjectOf(annotation),
				label: String(annotation.n),
				hint: annotation.text || annotation.quote || annotation.place.title,
				score: Math.max(rankLabel(query, String(annotation.n)), rankLabel(query, annotation.text)),
			}))
			.filter(({ score }) => query === "" || score > 0)
			.sort((a, b) => b.score - a.score || Number(b.label) - Number(a.label))
			.slice(0, MOST_SHOWN);
		report({ query, items, done: true });
	}, [query, wanted, annotations, hold.kind, report]);
	return null;
}

export function AnnotationChip({ subject, label, WithTooltip }: ChipProps<AnnotationSubject>) {
	return (
		<WithTooltip
			render={<Mention className={styles.chip} data-color={subject.color} />}
			tooltip={subject.text || subject.quote || subject.where}
		>
			@{label}
			{subject.text !== "" && <span className={styles.chipWords}> {subject.text.slice(0, 40)}</span>}
		</WithTooltip>
	);
}
