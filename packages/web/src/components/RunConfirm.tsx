/**
 * RunConfirm.tsx: mounted once in App, the one question before Perch starts a program a person did not type into a
 * terminal: the Navigator's Run and `tab.new`/`project.new` with `argv` (a mod, a key, Settings' Log in, `perch mod
 * do`), all asked through `askRun`/`confirmRun` (runs.ts). It is app-owned on purpose: not a stock screen and no slot,
 * so no mod draws it or is handed its answer. It shows the host, folder and program exactly as the core holds them to
 * run (`workspace.run.asked`): each field and each argument on its own, in the order its characters are stored
 * (no right-to-left reordering), any hidden character written out, a long one scrolled, never cut.
 *
 * One question at a time, the oldest first: a newer one waits and never takes over the buttons of the one on screen.
 * Each opens with Cancel focused, so an Enter meant for something else, or held over, runs nothing. It runs only on a
 * person's own press made on that question: a trusted click whose press began on its Run, or a fresh (not held) Enter
 * while Run has the focus, which Tab moves between the two buttons and never out of the dialog. While it is up its keys
 * are its own: no dialog beneath sees them. Escape, Cancel or a click outside runs nothing. In the desktop app it covers
 * a browser tab's native page (`BROWSER_COVERS`) and takes the keyboard from it.
 */
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useRunAsk, type RunQuestion } from "../runs";
import { visibleText } from "../visibleText";
import { focusMainResponder } from "../browserNative";
import { button } from "./ui/button";

/** Whether an event is the person's own (the browser's `isTrusted`), not one a script dispatched. Tests stand in for
 * the person here; nothing a mod reaches can. */
export const personal = { event: (event: Event) => event.isTrusted };

const FIELD = "m-0 block min-w-0 max-h-40 overflow-auto rounded-ui bg-surface-0 px-2 py-1 font-mono text-[0.8rem] text-fg whitespace-pre-wrap [overflow-wrap:anywhere]";
/** Characters in the order they are stored and run, whatever their script's direction. */
const STORED_ORDER = { direction: "ltr", unicodeBidi: "isolate-override" } as const;

function Literal({ id, value }: { id: string; value: string }) {
  return <bdi dir="ltr" className={FIELD} style={STORED_ORDER} data-testid={id}>{visibleText(value)}</bdi>;
}

export function RunConfirm() {
  const question = useRunAsk((s) => s.queue[0]);
  // Keyed by its request: a question's buttons, focus and press belong to it alone.
  return question ? <Question key={question.requestId} question={question} /> : null;
}

function Question({ question }: { question: RunQuestion & { answer: (run: boolean) => void } }) {
  const runRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // A press on this question's Run: a click whose press began elsewhere, or on an earlier question, does not count.
  const pressed = useRef(false);
  useEffect(() => {
    cancelRef.current?.focus();
    focusMainResponder(cancelRef.current);
    function onKey(event: KeyboardEvent) {
      // Above every other dialog: nothing beneath hears a key while the question is up.
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.isComposing || event.repeat || !personal.event(event)) return;
      if (event.key === "Tab") {
        const next = document.activeElement === cancelRef.current ? runRef.current : cancelRef.current;
        next?.focus();
        focusMainResponder(next);
      } else if (event.key === "Escape") question.answer(false);
      else if (event.key === "Enter") {
        if (document.activeElement === runRef.current) question.answer(true);
        else if (document.activeElement === cancelRef.current) question.answer(false);
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [question]);
  const fields: [string, string, string][] = [["Host", "host", question.host], ["Folder", "folder", question.folder]];
  return createPortal(
    <div className="fixed inset-0 z-[10001] flex items-center justify-center bg-[rgba(0,0,0,0.55)]" onClick={() => question.answer(false)}>
      <div
        className="flex w-[min(480px,calc(100vw_-_2rem))] max-h-[calc(100dvh_-_2rem)] flex-col gap-3 overflow-auto rounded-ui bg-panel-bg p-4 shadow-[0_16px_48px_rgba(0,0,0,0.55)]"
        role="alertdialog" aria-modal="true" aria-labelledby="run-confirm-title" data-testid="run-confirm"
        onClick={(event) => event.stopPropagation()}
      >
        <p id="run-confirm-title" className="m-0 text-[0.88rem] text-fg">Run in a new terminal?</p>
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-2">
          {fields.map(([label, id, value]) => <div key={id} className="contents">
            <dt className="text-[0.78rem] text-subtext-0">{label}</dt>
            <dd className="m-0 min-w-0"><Literal id={`run-confirm-${id}`} value={value} /></dd>
          </div>)}
          {question.argv ? <>
            <dt className="text-[0.78rem] text-subtext-0">Program</dt>
            <dd className="m-0 min-w-0"><Literal id="run-confirm-program" value={question.argv[0] ?? ""} /></dd>
            {question.argv.length > 1 && <>
              <dt className="text-[0.78rem] text-subtext-0">Arguments</dt>
              <dd className="m-0 min-w-0"><ol className="m-0 flex list-none flex-col gap-1 p-0" data-testid="run-confirm-arguments">
                {question.argv.slice(1).map((arg, index) => <li key={index}><Literal id={`run-confirm-arg-${index + 1}`} value={arg} /></li>)}
              </ol></dd>
            </>}
          </> : <>
            <dt className="text-[0.78rem] text-subtext-0">Command</dt>
            <dd className="m-0 min-w-0"><Literal id="run-confirm-command" value={question.command ?? ""} /></dd>
          </>}
        </dl>
        <div className="flex justify-end gap-2">
          <button type="button" ref={cancelRef} className={button()} data-testid="run-confirm-cancel" onClick={() => question.answer(false)}>Cancel</button>
          <button
            type="button" ref={runRef} className={button({ variant: "primary" })} data-testid="run-confirm-accept"
            onPointerDown={(event) => { pressed.current = personal.event(event.nativeEvent); }}
            onClick={(event) => { if (pressed.current && personal.event(event.nativeEvent)) question.answer(true); }}
          >Run</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
