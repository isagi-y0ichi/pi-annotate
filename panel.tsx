// The registry: every annotation on every screen, to search, step through, reference, finish and delete.

import {
	ArrowDownwardIcon,
	ArrowUpwardIcon,
	CheckIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	CloseIcon,
	DeleteIcon,
	DrawIcon,
	EditIcon,
	RedoIcon,
	ReplyIcon,
	RestartAltIcon,
	UndoIcon,
	useMessages,
	VisibilityIcon,
	VisibilityOffIcon,
} from "@earendil-works/pi-roam/v1/web";
import { type ComponentType, type KeyboardEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import styles from "./annotations.module.css";
import type { Annotation } from "./contract.ts";
import { type Group, groupsOf, PAGE, pageOf, stepFrom } from "./groups.ts";
import { messages } from "./messages.ts";
import { PanelSpot, useMovable } from "./movable.ts";

export type Acts = {
	readonly go: (annotation: Annotation) => void;
	readonly reference: ((annotations: readonly Annotation[]) => void) | undefined;
	readonly done: (annotation: Annotation) => void;
	readonly remove: (annotation: Annotation) => void;
};

export type PanelView = {
	readonly all: readonly Annotation[];
	readonly here: ReadonlySet<string>;
	readonly current: string | undefined;
	readonly hidden: boolean;
	readonly failed: boolean;
	readonly acts: Acts;
	readonly onDraw: () => void;
	readonly onHide: () => void;
	/** Nothing where there is nothing to take back or do again. */
	readonly onUndo: (() => void) | undefined;
	readonly onRedo: (() => void) | undefined;
};

/** The list over the page, wherever the person puts it. */
export function FloatingPanel({ view, onClose }: { readonly view: PanelView; readonly onClose: () => void }) {
	const { box, grip } = useMovable(PanelSpot);
	return (
		<div className={styles.panel} data-annotations-panel="" {...box}>
			<Panel floating={{ onClose, grip }} view={view} />
		</div>
	);
}

type Floating = { readonly onClose: () => void; readonly grip: ReturnType<typeof useMovable>["grip"] };

export function Panel({ view, floating }: { readonly view: PanelView; readonly floating?: Floating }) {
	const { all, here, current, hidden, failed, acts, onDraw, onHide, onUndo, onRedo } = view;
	const { t } = useMessages(messages);
	const [query, setQuery] = useState("");
	const groups = useMemo(() => groupsOf(all, here, query), [all, here, query]);
	const [wanted, setWanted] = useState(0);
	const shown = pageOf(groups, wanted);
	const open = shown.groups.filter(({ kind }) => kind !== "done").flatMap(({ items }) => items);
	const at = groups.flatMap(({ items }) => items).findIndex(({ key }) => key === current);
	// Stepped to: its page, whichever is open.
	useLayoutEffect(() => {
		if (at >= 0) setWanted(Math.floor(at / PAGE));
	}, [at]);
	const list = useRef<HTMLDivElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: again when another is gone to
	useLayoutEffect(() => {
		list.current?.querySelector("[aria-current='true']")?.scrollIntoView({ block: "nearest" });
	}, [current, shown.page]);
	const step = (by: 1 | -1) => {
		if (hidden) return;
		const next = stepFrom(groups, current, by);
		if (next !== undefined) acts.go(next);
	};
	const onKeyDown = (event: KeyboardEvent) => {
		const letter = event.key.toLowerCase();
		if ((event.metaKey || event.ctrlKey) && (letter === "z" || letter === "y")) {
			// The search field has an undo of its own; the layer around a floating panel would take the key again.
			if (event.target instanceof HTMLInputElement) return;
			event.preventDefault();
			event.stopPropagation();
			if (letter === "y" || event.shiftKey) onRedo?.();
			else onUndo?.();
		} else if (event.key === "Escape" && floating !== undefined) {
			event.preventDefault();
			event.stopPropagation();
			floating.onClose();
		} else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			step(event.key === "ArrowDown" ? 1 : -1);
		}
	};
	return (
		<section
			aria-label={t("annotations")}
			className={floating === undefined ? styles.pane : styles.inner}
			data-annotations-list=""
			onKeyDown={onKeyDown}
		>
			<header
				className={floating === undefined ? styles.head : `${styles.head} ${styles.grip}`}
				title={floating === undefined ? undefined : t("move")}
				{...floating?.grip}
			>
				<strong className={styles.title}>{t("annotations")}</strong>
				<Act Icon={DrawIcon} label={t("annotate")} onPress={onDraw} />
				<Act Icon={UndoIcon} label={t("undoMark")} onPress={onUndo} />
				<Act Icon={RedoIcon} label={t("redoMark")} onPress={onRedo} />
				<Act
					Icon={hidden ? VisibilityOffIcon : VisibilityIcon}
					label={t(hidden ? "show" : "hide")}
					onPress={onHide}
				/>
				{floating !== undefined && <Act Icon={CloseIcon} label={t("close")} onPress={floating.onClose} />}
			</header>
			<div className={styles.head}>
				<input
					aria-label={t("search")}
					className={styles.search}
					onChange={(event) => setQuery(event.currentTarget.value)}
					placeholder={t("search")}
					type="search"
					value={query}
				/>
				<Act Icon={ArrowUpwardIcon} label={t("previous")} onPress={hidden ? undefined : () => step(-1)} />
				<Act Icon={ArrowDownwardIcon} label={t("next")} onPress={hidden ? undefined : () => step(1)} />
			</div>
			<div className={styles.list} ref={list}>
				{failed && <p role="alert">{t("loadFailed")}</p>}
				{!failed && groups.length === 0 && (
					<p className={styles.none}>{t(query.trim() === "" ? "empty" : "noMatch")}</p>
				)}
				{shown.groups.map((group) => (
					<GroupList
						acts={acts}
						current={current}
						group={group}
						hidden={hidden}
						key={`${group.kind} ${group.items[0]!.key}`}
					/>
				))}
			</div>
			{shown.pages > 1 && (
				<nav aria-label={t("pages")} className={styles.pages}>
					<span>{t("shownOf", shown.from + 1, shown.to, shown.count)}</span>
					<Act
						Icon={ChevronLeftIcon}
						label={t("previousPage")}
						onPress={shown.page === 0 ? undefined : () => setWanted(shown.page - 1)}
					/>
					<span>{t("pageOf", shown.page + 1, shown.pages)}</span>
					<Act
						Icon={ChevronRightIcon}
						label={t("nextPage")}
						onPress={shown.page === shown.pages - 1 ? undefined : () => setWanted(shown.page + 1)}
					/>
				</nav>
			)}
			{open.length > 0 && (
				<footer className={styles.foot}>
					<button
						className={styles.wide}
						disabled={acts.reference === undefined}
						onClick={() => acts.reference?.(open)}
						title={acts.reference === undefined ? t("noChat") : undefined}
						type="button"
					>
						{shown.pages === 1 ? t("addAll") : t("addPage", open.length)}
					</button>
				</footer>
			)}
		</section>
	);
}

function GroupList(props: {
	readonly group: Group;
	readonly current: string | undefined;
	readonly hidden: boolean;
	readonly acts: Acts;
}) {
	const { group, current, hidden, acts } = props;
	const { t } = useMessages(messages);
	const title =
		group.kind === "here"
			? t("here")
			: group.kind === "done"
				? t("doneGroup")
				: group.title || t(group.items[0]!.place.scope === "app" ? "everywhere" : "elsewhere");
	return (
		<>
			<h3 className={styles.group}>{title}</h3>
			<ul className={styles.rows}>
				{group.items.map((annotation) => (
					<li className={styles.row} data-color={annotation.color} key={annotation.key}>
						<button
							aria-current={annotation.key === current}
							className={styles.rowMain}
							disabled={hidden}
							onClick={() => acts.go(annotation)}
							title={hidden ? t("areHidden") : undefined}
							type="button"
						>
							<span className={styles.rowNumber}>{annotation.n}</span>
							<span className={styles.rowWords}>
								<span className={styles.rowText}>{annotation.text || t("noText")}</span>
								{annotation.quote !== "" && <span className={styles.rowQuote}>{annotation.quote}</span>}
							</span>
						</button>
						<span className={styles.rowActs}>
							<MarkActs acts={acts} annotation={annotation} />
						</span>
					</li>
				))}
			</ul>
		</>
	);
}

/** What can be done with one mark, in the panel and beside the mark itself. */
export function MarkActs(props: {
	readonly annotation: Annotation;
	readonly acts: Acts;
	readonly onEdit?: () => void;
}) {
	const { annotation, acts, onEdit } = props;
	const { t } = useMessages(messages);
	const { reference } = acts;
	return (
		<>
			{onEdit !== undefined && <Act Icon={EditIcon} label={t("edit")} onPress={onEdit} />}
			<Act
				Icon={ReplyIcon}
				label={t(reference === undefined ? "noChat" : "reference")}
				onPress={reference === undefined ? undefined : () => reference([annotation])}
			/>
			<Act
				Icon={annotation.done ? RestartAltIcon : CheckIcon}
				label={t(annotation.done ? "reopen" : "markDone")}
				onPress={() => acts.done(annotation)}
			/>
			<Act Icon={DeleteIcon} label={t("remove")} onPress={() => acts.remove(annotation)} />
		</>
	);
}

export function Act(props: {
	readonly Icon: ComponentType;
	readonly label: string;
	readonly onPress: (() => void) | undefined;
}) {
	const { Icon, label, onPress } = props;
	return (
		<button
			aria-label={label}
			className={styles.act}
			disabled={onPress === undefined}
			onClick={onPress}
			title={label}
			type="button"
		>
			<Icon />
		</button>
	);
}
