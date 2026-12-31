// The annotations for the page's life: the controls in the title bar, the overlay over the window, and what React draws
// in it (the drawing bar, an open mark's tools, the panel and a word when something went wrong).

import { IconButton } from "@earendil-works/elanor-react";
import {
	createPortal,
	DrawIcon,
	navigate,
	RedoIcon,
	UndoIcon,
	useAction,
	useCommand,
	useHeld,
	useMessages,
	ViewAgendaIcon,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import styles from "./annotations.module.css";
import { Annotate, HideAll, OpenPanel, RedoMark, UndoMark } from "./commands.ts";
import { type Annotation, Annotations, COLORS, type Color, MOST } from "./contract.ts";
import { type Change, changed, EMPTY, type History, redone, undone } from "./history.ts";
import { chipOf } from "./mention.tsx";
import { messages } from "./messages.ts";
import { BarSpot, useMovable } from "./movable.ts";
import { Overlay, type Seen, type Tool } from "./overlay.ts";
import { Act, type Acts, FloatingPanel, MarkActs, type PanelView } from "./panel.tsx";
import { annotationsPlugin } from "./plugin.ts";
import { Hidden } from "./preferences.ts";
import { anyWriter, onWriters, setOverlay, setView, writerNow } from "./stage.ts";

const READ = ["annotations"] as const;
const NONE: readonly Annotation[] = [];
const NOTHING_SEEN: Seen = { here: new Set(), page: "", modal: "" };

export function AnnotationsHold() {
	const { t } = useMessages(messages);
	const hold = useHeld(Annotations, {}, READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const all = held?.data.annotations ?? NONE;
	const saving = useAction(held);
	const looking = useAction();
	const [hidden, setHidden] = usePreference(Hidden);
	const [overlay, setShown] = useState<Overlay>();
	const [drawing, setDrawing] = useState(false);
	const [tool, setTool] = useState<Tool>("lasso");
	const [color, setColor] = useState<Color>("red");
	const [panel, setPanel] = useState(false);
	const [open, setOpen] = useState<string>();
	const [current, setCurrent] = useState<string>();
	const [seen, setSeen] = useState(NOTHING_SEEN);
	const [removed, setRemoved] = useState<Annotation>();
	const [word, setWord] = useState<string>();
	const canWrite = useSyncExternalStore(onWriters, anyWriter);

	const history = useRef(EMPTY);
	const [ways, setWays] = useState({ undo: false, redo: false });
	// The server numbers a new mark: one deleted and brought back has to say which it had.
	const numbers = useRef(new Map<string, number>());
	for (const { key, n } of all) numbers.current.set(key, n);

	const keep = (next: History) => {
		history.current = next;
		setWays({ undo: next.past.length > 0, redo: next.future.length > 0 });
	};
	const send = ({ before, after }: Change) => {
		if (held === undefined) return setWord(t("notSaved"));
		void saving.overlap(async (ctx) => {
			if (after !== undefined) await held.plain.put({ ...after, n: numbers.current.get(after.key) ?? after.n }, ctx);
			else if (before !== undefined) await held.plain.remove({ key: before.key }, ctx);
		});
	};
	const save = (annotation: Annotation) => {
		if (held === undefined) return setWord(t("notSaved"));
		const before = all.find(({ key }) => key === annotation.key);
		if (before === undefined && all.length >= MOST) return setWord(t("full", MOST));
		const change = { before, after: annotation };
		keep(changed(history.current, change));
		send(change);
	};
	const step = (way: typeof undone) => {
		const stepped = way(history.current);
		if (stepped === undefined) return;
		setRemoved(undefined);
		setOpen(undefined);
		keep(stepped[0]);
		send(stepped[1]);
	};
	const undo = () => step(undone);
	const redo = () => step(redone);
	const hide = (next: boolean) => {
		if (next) {
			setOpen(undefined);
			setCurrent(undefined);
			if (drawing) overlay?.draw(false);
		}
		void looking.overlap((ctx) => setHidden(next, ctx));
	};
	/** For the next marks, and for the one that is open. One being written on is the overlay's to paint. */
	const paint = (next: Color) => {
		setColor(next);
		const chosen = all.find(({ key }) => key === open);
		if (chosen !== undefined && chosen.color !== next) save({ ...chosen, color: next });
	};
	const latest = useRef({ save, undo, redo, t });
	latest.current = { save, undo, redo, t };

	useEffect(() => {
		const made = new Overlay({
			words: { write: t("write") },
			save: (annotation) => latest.current.save(annotation),
			open: setOpen,
			drawing: setDrawing,
			tool: setTool,
			seen: setSeen,
			navigate,
			isHidden: () => setWord(latest.current.t("areHidden")),
			undo: () => latest.current.undo(),
			redo: () => latest.current.redo(),
			notFound: ({ n }) => setWord(latest.current.t("notShown", n)),
		});
		setShown(made);
		setOverlay(made);
		return () => {
			setOverlay(undefined);
			made.close();
		};
	}, [t]);
	useEffect(() => overlay?.sync(all), [overlay, all]);
	useEffect(() => overlay?.hide(hidden), [overlay, hidden]);
	useEffect(() => overlay?.pick(tool, color), [overlay, tool, color]);
	useEffect(() => overlay?.opened(open), [overlay, open]);
	useEffect(() => {
		if (removed === undefined && word === undefined) return;
		const timer = setTimeout(() => {
			setRemoved(undefined);
			setWord(undefined);
		}, 7000);
		return () => clearTimeout(timer);
	}, [removed, word]);

	const draw = () => {
		if (hidden) hide(false);
		setOpen(undefined);
		overlay?.draw(!drawing);
	};
	const togglePanel = useCallback(() => setPanel((shown) => !shown), []);
	const ready = overlay !== undefined && held !== undefined;
	useCommand(Annotate, ready ? draw : undefined);
	useCommand(OpenPanel, ready ? togglePanel : undefined);
	useCommand(HideAll, () => hide(!hidden));
	useCommand(UndoMark, ways.undo ? undo : undefined);
	useCommand(RedoMark, ways.redo ? redo : undefined);

	/** Off the screen, and under Done in the panel. */
	const finish = (annotation: Annotation) => {
		setOpen(undefined);
		setCurrent((key) => (key === annotation.key ? undefined : key));
		overlay?.leave(annotation.key);
		if (!annotation.done) save({ ...annotation, done: true });
	};
	const acts: Acts = {
		go: ({ key }) => {
			setCurrent(key);
			setOpen(undefined);
			void overlay?.go(key);
		},
		reference: canWrite
			? (annotations) => {
					const writer = writerNow();
					if (writer === undefined) return setWord(t("noChat"));
					writer.insert(annotations.flatMap((annotation) => [chipOf(annotation), " "]));
					writer.focus();
					// Handed over: the message has all it says, the screen is free again.
					for (const annotation of annotations) finish(annotation);
				}
			: undefined,
		done: (annotation) => {
			if (!annotation.done) return finish(annotation);
			setOpen(undefined);
			save({ ...annotation, done: false });
		},
		remove: (annotation) => {
			if (held === undefined) return;
			setOpen(undefined);
			const change = { before: annotation, after: undefined };
			keep(changed(history.current, change));
			send(change);
			setRemoved(annotation);
		},
	};
	const opened = all.find(({ key }) => key === open);
	const left = all.filter(({ done }) => !done).length;
	const view: PanelView = {
		all,
		here: seen.here,
		current,
		hidden,
		failed: hold.kind === "failed",
		acts,
		onDraw: draw,
		onHide: () => hide(!hidden),
		onUndo: ways.undo ? undo : undefined,
		onRedo: ways.redo ? redo : undefined,
	};
	// Every render: the pane shows what this one would.
	useEffect(() => setView(view));
	useEffect(() => () => setView(undefined), []);
	const wrong = word ?? (saving.error === undefined ? undefined : t("notSaved"));
	return (
		<>
			<TitleBarItem id={annotationsPlugin.id("annotate")}>
				<IconButton
					aria-label={t("annotate")}
					aria-pressed={drawing}
					data-annotate=""
					disabled={!ready}
					onClick={draw}
					title={t("annotate")}
				>
					<DrawIcon />
				</IconButton>
			</TitleBarItem>
			<TitleBarItem id={annotationsPlugin.id("panel")}>
				<IconButton
					aria-label={left === 0 ? t("annotations") : `${t("annotations")}: ${left}`}
					aria-pressed={panel}
					data-annotations-open=""
					onClick={togglePanel}
					title={t("annotations")}
				>
					<ViewAgendaIcon />
				</IconButton>
			</TitleBarItem>
			{overlay !== undefined &&
				opened !== undefined &&
				createPortal(
					<MarkActs
						acts={acts}
						annotation={opened}
						onEdit={() => {
							setOpen(undefined);
							overlay.edit(opened.key);
						}}
					/>,
					overlay.tools,
				)}
			{overlay !== undefined &&
				createPortal(
					<>
						{drawing && (
							<DrawBar
								color={color}
								onColor={paint}
								onDone={draw}
								onList={togglePanel}
								onTool={setTool}
								tool={tool}
								view={view}
							/>
						)}
						{panel && <FloatingPanel onClose={togglePanel} view={view} />}
						{(wrong !== undefined || removed !== undefined) && (
							<output className={styles.word}>
								{wrong ?? t("removed", removed!.n)}
								{wrong === undefined && (
									<button className={styles.wordAct} onClick={undo} type="button">
										{t("undo")}
									</button>
								)}
							</output>
						)}
					</>,
					overlay.ui,
				)}
		</>
	);
}

function DrawBar(props: {
	readonly tool: Tool;
	readonly color: Color;
	readonly onTool: (tool: Tool) => void;
	readonly onColor: (color: Color) => void;
	readonly onDone: () => void;
	readonly onList: () => void;
	readonly view: PanelView;
}) {
	const { tool, color, onTool, onColor, onDone, onList, view } = props;
	const { box, grip } = useMovable(BarSpot);
	const { t } = useMessages(messages);
	// Presses keep the focus where it is: on the layer, whose keys are L, R and Esc.
	return (
		<div className={`${styles.drawBar} ${styles.grip}`} data-annotations-bar="" title={t("move")} {...grip} {...box}>
			{(["lasso", "rect"] as const).map((one) => (
				<button
					aria-label={t(one)}
					aria-pressed={one === tool}
					className={styles.act}
					key={one}
					onClick={() => onTool(one)}
					onPointerDown={(event) => event.preventDefault()}
					title={t(one)}
					type="button"
				>
					<svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
						{one === "lasso" ? (
							<path d="M7 16.5C2 14 3 5 12 4.500c10-.5 11 9.500 3 11.500-3 .8-6.500.5-7.500-.5-1.500-1.500 1.500-3 2.500-1 .8 2-1 4.500-3 5.500" />
						) : (
							<path d="M3.500 6 20.500 5.500M19.800 4.500 20 19M21 18.300 4 18.800M4.500 19.800 4.200 4.800" />
						)}
					</svg>
				</button>
			))}
			<span className={styles.divider} />
			{COLORS.map((one) => (
				<button
					aria-label={t("color", one)}
					aria-pressed={one === color}
					className={styles.swatch}
					data-color={one}
					key={one}
					onClick={() => onColor(one)}
					onPointerDown={(event) => event.preventDefault()}
					type="button"
				/>
			))}
			<span className={styles.divider} />
			<span className={styles.hint}>{t("drawHint")}</span>
			<Act Icon={UndoIcon} label={t("undoMark")} onPress={view.onUndo} />
			<Act Icon={RedoIcon} label={t("redoMark")} onPress={view.onRedo} />
			<button className={styles.finish} onClick={onList} type="button">
				{t("all")}
			</button>
			<button className={styles.finish} onClick={onDone} type="button">
				{t("finish")}
			</button>
		</div>
	);
}
