//! Browser notes, the stock screen `stock:browser-notes`: Design mode's tray beside a browser page, with the notes the
//! person wrote on its elements (docs/CONTEXT-BRIDGE.md). A note is an element they pointed at (in the desktop app,
//! Design mode's picker: Esc stops, Tab and Shift-Tab walk the page's controls, Enter picks), their comment and intent,
//! and marks they drew on its picture: pen, arrow and box, undone one at a time; B boxes the whole element.
//!
//! The notes are the core's and every action is Perch's (DECISIONS 2026-11-09): save, delete, share with the
//! workspace's agents (`perch browser notes`) and Send, which opens Ask agent on the chosen notes. Nothing reaches an
//! agent but by that dialog's Send or by Share. This screen keeps the strokes; the core draws them on the picture.
//! Perch shows this screen, or the person's package chosen for it (`perch mod use stock:browser-notes <id>`), with the
//! same props.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:browser-notes` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files
//! beside it (docs/MOD-SDK.md).
import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { cn, ghostButton, type BrowserNote, type BrowserNoteIntent, type BrowserNoteStroke, type BrowserNotesProps } from "@perch/sdk";

const BUTTON_LOOK = "min-h-7 px-2 text-[11px] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg";
const INTENTS: { value: BrowserNoteIntent; label: string }[] = [{ value: "fix", label: "Fix" }, { value: "change", label: "Change" }, { value: "question", label: "Question" }];
const TOOLS: { value: BrowserNoteStroke["tool"]; label: string }[] = [{ value: "pen", label: "Pen" }, { value: "arrow", label: "Arrow" }, { value: "box", label: "Box" }];
/** The box B draws: just inside the picture, which is the element's. */
const WHOLE: BrowserNoteStroke = { tool: "box", points: [[0.02, 0.02], [0.98, 0.98]] };
/** What the core keeps of a drawing: more strokes, or points in one pen line, and it refuses the save. */
const STROKES_MAX = 100;
const POINTS_MAX = 1000;
/** Picks already opened: a tray shown again (another tab and back) does not reopen its last pick. */
const opened = new Set<string>();
/** Writing given to save but not yet seen in a note, by note id: a refused or lost save leaves it here, so the note
 * reopens with it rather than without it. */
const drafts = new Map<string, { comment: string; intent: BrowserNote["intent"]; strokes: BrowserNoteStroke[] }>();
const holds = (note: BrowserNote, draft: { comment: string; intent: string; strokes: BrowserNoteStroke[] }) =>
  draft.comment === note.comment && draft.intent === note.intent && JSON.stringify(draft.strokes) === JSON.stringify(note.strokes);

const label = (note: BrowserNote) => {
  const { role, name, tag } = note.element;
  return name ? `${role || tag} “${name}”` : role || `<${tag}>`;
};

export default function BrowserNotes({ notes, picking, picked, pictures, error, actions }: BrowserNotesProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const BUTTON = cn(ghostButton, BUTTON_LOOK);
  // A pick made a note: open it for its comment.
  useEffect(() => { if (picked && !opened.has(picked)) { opened.add(picked); setOpen(picked); } }, [picked]);
  // A save the core kept: its note now holds the writing.
  useEffect(() => { for (const each of notes) { const draft = drafts.get(each.id); if (draft && holds(each, draft)) drafts.delete(each.id); } }, [notes]);
  const ids = new Set(notes.map((note) => note.id));
  const live = chosen.filter((id) => ids.has(id));
  const note = notes.find((candidate) => candidate.id === open);
  // Send and Share act on the chosen notes, or on all of them when none is chosen.
  const acting = live.length ? live : notes.map((each) => each.id);
  const allShared = acting.length > 0 && notes.filter((each) => acting.includes(each.id)).every((each) => each.shared);
  return (
    <aside className="browser-notes flex h-full min-h-0 w-full flex-col gap-2 overflow-hidden bg-surface-0 p-2 text-[11px] text-fg" data-testid="browser-notes" aria-label="Notes on this page">
      <div className="flex items-center gap-1">
        <h2 className="m-0 min-w-0 flex-1 truncate text-[12px] font-semibold">Notes on this page{notes.length ? ` (${notes.length})` : ""}</h2>
        {actions.pick && !picking && <button type="button" className={BUTTON} onClick={() => actions.pick?.()}>Pick an element</button>}
        {actions.pick && picking && <button type="button" className={BUTTON} onClick={() => actions.pick?.(false)}>Stop picking</button>}
        <button type="button" className={BUTTON} aria-label="Close notes" title="Close notes" onClick={actions.close}>×</button>
      </div>
      {picking
        ? <p className="m-0 text-subtext-0" role="status">Point at an element and click it. Tab and Shift-Tab walk the page's controls, Enter picks, Esc stops. The page does not see the pointer.</p>
        : !actions.pick && <p className="m-0 text-subtext-0">Pick elements in Design mode in the desktop app's window; their notes show here too.</p>}
      {error && <p className="m-0 break-words text-red" role="alert">{error}</p>}
      {note
        ? <Editor key={note.id} note={note} pictures={pictures[note.id]} actions={actions} onDone={() => setOpen(null)} button={BUTTON} />
        : <>
          <ul className="m-0 flex min-h-0 flex-1 list-none flex-col gap-1 overflow-y-auto p-0" aria-label="Notes">
            {notes.map((each) => (
              <li key={each.id} className="flex items-start gap-2 rounded-ui bg-surface-1 p-2">
                <input type="checkbox" aria-label={`Choose note on ${label(each)}`} checked={live.includes(each.id)}
                  onChange={(event) => setChosen((now) => (event.target.checked ? [...now.filter((id) => ids.has(id)), each.id] : now.filter((id) => id !== each.id)))} />
                <button type="button" className="grid min-w-0 flex-1 gap-[2px] bg-transparent p-0 text-left text-fg [border:0] [font:inherit]" onClick={() => setOpen(each.id)}>
                  <span className="truncate"><span className="text-subtext-0">{INTENTS.find((intent) => intent.value === each.intent)?.label}: </span>{each.comment || "No comment yet"}</span>
                  <span className="truncate text-subtext-0">{label(each)}{each.shared ? " · shared" : ""}{each.sent ? " · sent" : ""}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap justify-end gap-1">
            <button type="button" className={BUTTON} disabled={!live.length} onClick={() => { actions.delete(live); setChosen([]); }}>Delete</button>
            <button type="button" className={BUTTON} disabled={!acting.length} title="Agents in this workspace can read shared notes with perch browser notes" onClick={() => actions.share(acting, !allShared)}>
              {allShared ? "Stop sharing" : "Share with agents in this workspace"}
            </button>
            <button type="button" className={cn(BUTTON, "bg-surface-1")} disabled={!acting.length} onClick={() => actions.send(acting)}>{live.length ? "Ask agent about chosen…" : "Ask agent about all…"}</button>
          </div>
        </>}
    </aside>
  );
}

function Editor({ note, pictures, actions, onDone, button }: { note: BrowserNote; pictures: BrowserNotesProps["pictures"][string] | undefined; actions: BrowserNotesProps["actions"]; onDone(): void; button: string }) {
  const start = drafts.get(note.id) ?? note;
  const [comment, setComment] = useState(start.comment);
  const [intent, setIntent] = useState(start.intent);
  const [strokes, setStrokes] = useState(start.strokes);
  const [tool, setTool] = useState<BrowserNoteStroke["tool"]>("box");
  // Changed by the person: unlike the note as it opened (an edit in another window meanwhile is not theirs to save
  // over) and as it is now (a save that landed is done).
  const [opened] = useState(note);
  const differs = (from: BrowserNote) => comment !== from.comment || intent !== from.intent || JSON.stringify(strokes) !== JSON.stringify(from.strokes);
  const changed = differs(opened) && differs(note);
  const load = actions.loadPictures;
  useEffect(() => { if (note.hasPicture && !pictures) load(note.id); }, [note.id, note.hasPicture, pictures, load]);
  // Leaving keeps what was written, however the editor goes (Done, the tray closing, a new pick, Design mode off): a
  // note is the person's unsent work.
  const draft = useRef({ comment, intent, strokes, changed, actions });
  draft.current = { comment, intent, strokes, changed, actions };
  const kept = useRef(false);
  const keep = useCallback(() => {
    const now = draft.current;
    if (kept.current || !now.changed) return;
    kept.current = true;
    drafts.set(note.id, { comment: now.comment, intent: now.intent, strokes: now.strokes });
    now.actions.save({ id: note.id, comment: now.comment, intent: now.intent, strokes: now.strokes });
  }, [note.id]);
  useEffect(() => keep, [keep]);
  const done = () => { keep(); onDone(); };
  const add = (stroke: BrowserNoteStroke) => setStrokes((now) => (now.length < STROKES_MAX ? [...now, stroke] : now));
  const keys = (event: ReactKeyboardEvent) => {
    if ((event.key === "b" || event.key === "B") && !event.metaKey && !event.ctrlKey && !event.altKey && !(event.target instanceof HTMLTextAreaElement) && note.hasPicture) {
      event.preventDefault();
      add(WHOLE);
    }
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto" onKeyDown={keys}>
      <p className="m-0 truncate text-subtext-0" title={note.element.selector}>{label(note)} · {note.title || note.url}</p>
      {note.hasPicture
        ? <>
          <Picture src={pictures?.picture} box={note.element.box} strokes={strokes} tool={tool} onStroke={add} />
          <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Drawing">
            {TOOLS.map((each) => <button key={each.value} type="button" className={cn(button, tool === each.value && "bg-surface-1")} aria-pressed={tool === each.value} onClick={() => setTool(each.value)}>{each.label}</button>)}
            <button type="button" className={button} disabled={!strokes.length} onClick={() => setStrokes((now) => now.slice(0, -1))}>Undo</button>
            <button type="button" className={button} title="Box the element (B)" disabled={strokes.length >= STROKES_MAX} onClick={() => add(WHOLE)}>Box element</button>
          </div>
        </>
        : <p className="m-0 text-subtext-0">No picture of this element (a secret field, a frame from another site, or too large a picture).</p>}
      <div className="flex gap-1" role="radiogroup" aria-label="Intent">
        {INTENTS.map((each) => <button key={each.value} type="button" role="radio" aria-checked={intent === each.value} className={cn(button, intent === each.value && "bg-surface-1")} onClick={() => setIntent(each.value)}>{each.label}</button>)}
      </div>
      <textarea className="min-h-20 resize-y rounded-ui bg-[var(--bg)] p-2 text-[11px] text-fg [border:0] [font-family:inherit] focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg" aria-label="Note" placeholder="What should change here?" maxLength={4096} value={comment} onChange={(event) => setComment(event.target.value)} />
      {note.hints.length > 0 && <p className="m-0 break-words text-subtext-0">Likely source (a guess): {note.hints.map((hint) => `${hint.path}:${hint.line}`).join(", ")}</p>}
      <div className="flex flex-wrap justify-end gap-1">
        <button type="button" className={button} onClick={() => { kept.current = true; drafts.delete(note.id); actions.delete([note.id]); onDone(); }}>Delete</button>
        <button type="button" className={cn(button, "bg-surface-1")} onClick={done}>{changed ? "Save" : "Done"}</button>
      </div>
    </div>
  );
}

/** The note's picture with its strokes over it. A stroke is kept when the button comes up: nothing is drawn while
 * the pointer moves, so no script runs per move in the desktop app (ponytail: no live preview of a stroke being drawn;
 * the window drawing it would need a host-drawn layer). */
function Picture({ src, box, strokes, tool, onStroke }: { src: string | null | undefined; box: BrowserNote["element"]["box"]; strokes: BrowserNoteStroke[]; tool: BrowserNoteStroke["tool"]; onStroke(stroke: BrowserNoteStroke): void }) {
  const area = useRef<HTMLDivElement>(null);
  const drawing = useRef<[number, number][] | null>(null);
  const at = (event: ReactPointerEvent): [number, number] => {
    const rect = area.current!.getBoundingClientRect();
    const part = (value: number, size: number) => Math.round(Math.min(1, Math.max(0, size > 0 ? value / size : 0)) * 1000) / 1000;
    return [part(event.clientX - rect.left, rect.width), part(event.clientY - rect.top, rect.height)];
  };
  const width = Math.max(1, box[2]), height = Math.max(1, box[3]);
  const line = Math.max(width, height) / 150;
  const xy = ([x, y]: [number, number]) => `${(x * width).toFixed(1)},${(y * height).toFixed(1)}`;
  return (
    <div ref={area} className="relative w-full cursor-crosshair select-none overflow-hidden rounded-ui bg-[var(--bg)]" style={{ aspectRatio: `${width} / ${height}` }}
      onPointerDown={(event) => { if (event.button === 0) { event.preventDefault(); drawing.current = [at(event)]; } }}
      onPointerMove={tool === "pen" ? (event) => { if (drawing.current && drawing.current.length < POINTS_MAX - 1) drawing.current.push(at(event)); } : undefined}
      onPointerUp={(event) => {
        const points = drawing.current;
        drawing.current = null;
        if (!points) return;
        const end = at(event);
        onStroke({ tool, points: tool === "pen" ? [...points, end] : [points[0]!, end] });
      }}
      onPointerLeave={() => { drawing.current = null; }}>
      {src ? <img src={src} alt="The element as it looked when picked" className="pointer-events-none absolute inset-0 h-full w-full" draggable={false} />
        : <span className="absolute inset-0 grid place-items-center text-subtext-0">{src === null ? "The picture is gone" : "Loading the picture…"}</span>}
      <svg data-perch-image="" className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        {strokes.map((stroke, i) => {
          const common = { fill: "none", stroke: "rgb(235,64,52)", strokeWidth: line, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
          const [a, b = a] = stroke.points as [[number, number], [number, number]?];
          if (stroke.tool === "pen") return <polyline key={i} {...common} points={stroke.points.map(xy).join(" ")} />;
          const [x1, y1] = [a[0] * width, a[1] * height], [x2, y2] = [b[0] * width, b[1] * height];
          if (stroke.tool === "box") return <rect key={i} {...common} x={Math.min(x1, x2)} y={Math.min(y1, y2)} width={Math.abs(x2 - x1)} height={Math.abs(y2 - y1)} />;
          const angle = Math.atan2(y2 - y1, x2 - x1), head = line * 5;
          const wing = (turn: number) => `${(x2 - head * Math.cos(angle + turn)).toFixed(1)},${(y2 - head * Math.sin(angle + turn)).toFixed(1)}`;
          return <polyline key={i} {...common} points={`${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${wing(0.5)} ${x2.toFixed(1)},${y2.toFixed(1)} ${wing(-0.5)}`} />;
        })}
      </svg>
    </div>
  );
}
