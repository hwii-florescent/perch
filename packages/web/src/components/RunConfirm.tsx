/**
 * RunConfirm.tsx: mounted once in App, the one question before Perch starts a program a person did not type into a
 * terminal: the Navigator's Run and `tab.new`/`project.new` with `argv` (a mod, a key, Settings' Log in, `perch mod
 * do`), all asked through `confirmRun` (runs.ts). It is app-owned on purpose: not a stock screen and no slot, so no mod
 * draws it or is handed its answer. It shows the host, folder and command line exactly as they will be used (any
 * hidden character written out, each field isolated left to right) and runs only on a person's own press made while
 * it is up: a trusted click on Run, or a fresh (not held) Enter. While it is up its keys are its own: no dialog
 * beneath sees them, so one Enter answers one question. Escape, Cancel or a click outside runs nothing.
 */
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useRunAsk } from "../runs";
import { visibleText } from "../visibleText";
import { button } from "./ui/button";

/** Whether an event is the person's own (the browser's `isTrusted`), not one a script dispatched. Tests stand in for
 * the person here; nothing a mod reaches can. */
export const personal = { event: (event: Event) => event.isTrusted };

const FIELD = "m-0 min-w-0 rounded-ui bg-surface-0 px-2 py-1 font-mono text-[0.8rem] text-fg whitespace-pre-wrap [overflow-wrap:anywhere] [unicode-bidi:isolate]";

export function RunConfirm() {
  const pending = useRunAsk((s) => s.pending);
  const runRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // A press on Run that started while this question was up: a click whose press began elsewhere does not count.
  const pressed = useRef(false);
  useEffect(() => {
    if (!pending) return;
    pressed.current = false;
    runRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      // Above every other dialog: nothing beneath hears a key while the question is up.
      if (event.key === "Tab") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.isComposing || event.repeat || !personal.event(event)) return;
      if (event.key === "Escape") pending!.answer(false);
      else if (event.key === "Enter") pending!.answer(document.activeElement !== cancelRef.current);
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pending]);
  if (!pending) return null;
  const fields: [string, string, string][] = [["Host", "host", pending.host], ["Folder", "folder", pending.path], ["Command", "command", pending.command]];
  return createPortal(
    <div className="fixed inset-0 z-[10001] flex items-center justify-center bg-[rgba(0,0,0,0.55)]" onClick={() => pending.answer(false)}>
      <div
        className="flex w-[min(480px,calc(100vw_-_2rem))] max-h-[calc(100dvh_-_2rem)] flex-col gap-3 overflow-auto rounded-ui bg-panel-bg p-4 shadow-[0_16px_48px_rgba(0,0,0,0.55)]"
        role="alertdialog" aria-modal="true" aria-labelledby="run-confirm-title" data-testid="run-confirm"
        onClick={(event) => event.stopPropagation()}
      >
        <p id="run-confirm-title" className="m-0 text-[0.88rem] text-fg">Run in a new terminal?</p>
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-2">
          {fields.map(([label, id, value]) => <div key={id} className="contents">
            <dt className="text-[0.78rem] text-subtext-0">{label}</dt>
            <dd className="m-0 min-w-0"><bdi dir="ltr" className={`block ${FIELD}`} data-testid={`run-confirm-${id}`}>{visibleText(value)}</bdi></dd>
          </div>)}
        </dl>
        <div className="flex justify-end gap-2">
          <button type="button" ref={cancelRef} className={button()} data-testid="run-confirm-cancel" onClick={() => pending.answer(false)}>Cancel</button>
          <button
            type="button" ref={runRef} className={button({ variant: "primary" })} data-testid="run-confirm-accept"
            onPointerDown={(event) => { pressed.current = personal.event(event.nativeEvent); }}
            onClick={(event) => { if (pressed.current && personal.event(event.nativeEvent)) pending.answer(true); }}
          >Run</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
