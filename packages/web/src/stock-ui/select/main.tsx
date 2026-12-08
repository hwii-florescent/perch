//! Select, the stock screen `stock:select`: Perch's one dropdown (the browser's `<select>` and `<datalist>` replaced):
//! a trigger that keeps focus and a `role="listbox"` drawn above clipping panes and dialogs. Every caller in Perch
//! and a package's `Select` from `@perch/sdk` opens this screen, or the person's package chosen for it
//! (`perch mod use stock:select <id>`), with the same props. Settings > Mods (the recovery page) always uses this
//! stock source, never a copy.
//!
//! Keyboard: arrows move, Enter or Space picks, Escape closes, typing jumps to a match (not while an input method is
//! composing); a click outside closes. `freeText` makes the trigger a text input whose options are suggestions.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:select` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files beside it
//! (docs/MOD-SDK.md).
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Chevron, cn, menuPanel, useDismissOnOutsideClick, type SelectOption, type SelectProps } from "@perch/sdk";

const GAP = 4;
const EDGE = 8;
const OPTION =
  "flex w-full cursor-pointer items-center justify-between gap-3 px-[0.9rem] py-[0.4rem] text-left text-[0.82rem] text-fg max-[700px]:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-40";

const textOf = (option: SelectOption) => option.text ?? (typeof option.label === "string" ? option.label : option.value);

/** The one dropdown. Replaces the browser's `<select>` and `<datalist>`: a trigger that keeps focus,
 * and a portal-rendered `role="listbox"` that escapes clipping panes and sits above dialogs. */
export default function Select({ value, onChange, options, className, ariaLabel, testId, id, title, disabled, placeholder, freeText, onKeyDown }: SelectProps) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // Free text only narrows the suggestions once the user has typed.
  const [typed, setTyped] = useState(false);
  const anchor = useRef<HTMLElement | null>(null);
  const list = useRef<HTMLDivElement>(null);
  // Where the open list goes, from the trigger's box; null until it is known, and the list is not drawn before: a
  // renderer that lays out after the commit (the native client) would otherwise draw it unplaced for a frame.
  const [place, setPlace] = useState<{ row: CSSProperties; start: number; maxHeight: number } | null>(null);
  // Whether the open list scrolls. WebKit sizes a scrolling box without its scrollbar, so the bar then takes the room of
  // the widest row and its label ends in an ellipsis: a list that scrolls keeps the bar's gutter in its width.
  const [scrolls, setScrolls] = useState(false);
  const search = useRef({ text: "", at: 0 });

  const shown = freeText && typed && value ? options.filter((option) => textOf(option).toLowerCase().includes(value.toLowerCase()) || option.value.toLowerCase().includes(value.toLowerCase())) : options;
  const selected = options.find((option) => option.value === value);
  const optionId = (index: number) => `${listId}-${index}`;

  function show(from: number) {
    if (disabled) return;
    setActive(from);
    setOpen(true);
  }
  function close() { setOpen(false); setTyped(false); setActive(-1); }
  function pick(option: SelectOption | undefined) {
    if (!option || option.disabled) return;
    onChange(option.value);
    close();
  }
  /** The next enabled option from `from` in `step` direction, wrapping. */
  function step(from: number, direction: 1 | -1) {
    for (let count = 1; count <= shown.length; count++) {
      const index = (from + direction * count + shown.length * count) % shown.length;
      if (!shown[index]!.disabled) return index;
    }
    return from;
  }
  const first = () => shown.findIndex((option) => !option.disabled);
  const last = () => shown.length - 1 - [...shown].reverse().findIndex((option) => !option.disabled);

  useLayoutEffect(() => {
    if (!open || !anchor.current) { setPlace(null); return; }
    const rect = anchor.current.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - GAP - EDGE;
    const above = rect.top - GAP - EDGE;
    const flip = below < 160 && above > below;
    setPlace({
      // A row across the window (less its margins) holding the list at the trigger's left edge.
      row: { left: EDGE, width: window.innerWidth - 2 * EDGE, ...(flip ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }) },
      start: Math.max(0, rect.left - EDGE),
      maxHeight: Math.min(flip ? above : below, 320),
    });
  }, [open, shown.length]);
  useLayoutEffect(() => {
    const box = list.current;
    setScrolls(!!box && box.scrollHeight > box.clientHeight + 1);
  }, [open, place, shown.length]);
  useEffect(() => {
    if (!open) return;
    // Anchored to a pixel position: any move of the page under it, or a resize, would strand it.
    // Only a scroll of something the trigger sits in: a terminal repainting elsewhere must not close it.
    const moved = (event: Event) => { const target = event.target; if (target === document || (target instanceof Node && anchor.current && target.contains(anchor.current))) close(); };
    window.addEventListener("resize", close);
    window.addEventListener("scroll", moved, true);
    return () => { window.removeEventListener("resize", close); window.removeEventListener("scroll", moved, true); };
  }, [open]);
  useEffect(() => {
    // Scrolls the list only: scrollIntoView would also scroll the page, which dismisses the list.
    const row = open && active >= 0 ? document.getElementById(optionId(active)) : null;
    const box = list.current;
    if (!row || !box) return;
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
  }, [open, active, place]);
  useDismissOnOutsideClick(open, (next) => { if (!next) close(); }, anchor, list);

  function handleKey(event: KeyboardEvent<HTMLElement>) {
    if (event.nativeEvent.isComposing) return;
    const consume = () => { event.preventDefault(); event.stopPropagation(); };
    const { key } = event;
    if (!open) {
      if (key === "ArrowDown" || key === "ArrowUp" || (!freeText && (key === "Enter" || key === " "))) {
        consume();
        show(Math.max(0, shown.findIndex((option) => option.value === value)));
        return;
      }
    } else if (key === "Escape") {
      // Closes this list only: an enclosing dialog or page handler must not see it.
      consume(); close(); return;
    } else if (key === "Tab") {
      close();
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      consume(); if (shown.length) setActive(active < 0 ? (key === "ArrowDown" ? first() : last()) : step(active, key === "ArrowDown" ? 1 : -1)); return;
    } else if (key === "Home" && !freeText) {
      consume(); setActive(first()); return;
    } else if (key === "End" && !freeText) {
      consume(); setActive(last()); return;
    } else if (key === "Enter" || (key === " " && !freeText)) {
      if (active >= 0 && shown[active]) { consume(); pick(shown[active]); return; }
      if (!freeText) { consume(); close(); return; }
    } else if (!freeText && key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const now = Date.now();
      search.current = { text: (now - search.current.at > 600 ? "" : search.current.text) + key.toLowerCase(), at: now };
      const from = Math.max(active, 0);
      const hit = [...shown.slice(from + (search.current.text.length === 1 ? 1 : 0)), ...shown.slice(0, from + 1)]
        .find((option) => !option.disabled && textOf(option).toLowerCase().startsWith(search.current.text));
      if (hit) { consume(); setActive(shown.indexOf(hit)); }
      return;
    }
    onKeyDown?.(event);
  }

  const shared = {
    ref: (element: HTMLElement | null) => { anchor.current = element; },
    id,
    title,
    disabled,
    "aria-label": ariaLabel,
    "aria-expanded": open,
    "aria-controls": open ? listId : undefined,
    "aria-activedescendant": open && active >= 0 ? optionId(active) : undefined,
    "data-testid": testId,
    onKeyDown: handleKey,
  } as const;

  return (
    <>
      {freeText ? (
        <input
          {...shared}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={placeholder}
          className={className}
          value={value}
          onChange={(event) => { onChange(event.target.value); setTyped(true); if (!open) { setActive(-1); setOpen(true); } else setActive(-1); }}
          onBlur={() => close()}
        />
      ) : (
        <button
          {...shared}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          data-value={value}
          className={cn("inline-flex items-center justify-between gap-2 text-left [font-family:inherit] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50", className)}
          onClick={() => (open ? close() : show(Math.max(0, shown.findIndex((option) => option.value === value))))}
        >
          <span className="min-w-0 flex-1 truncate">{selected ? selected.label : (placeholder ?? "")}</span>
          <Chevron open className="shrink-0 text-subtext-0" />
        </button>
      )}
      {open && shown.length > 0 && place && createPortal(
        // The list is as wide as its longest label (a session title, a path), never wider than the row. Where it would
        // pass the window's right edge, the space before it gives way and it slides back inside: the layout places it,
        // in the same frame, with nothing measured but the trigger.
        <div className="pointer-events-none fixed z-[9999] flex items-start" style={place.row}>
          <div aria-hidden="true" className="min-w-0 shrink" style={{ flexBasis: place.start }} />
          <div ref={list} id={listId} role="listbox" aria-label={ariaLabel} className={cn("pointer-events-auto max-w-full shrink-0", menuPanel)} style={{ maxHeight: place.maxHeight, overflowY: "auto", ...(scrolls ? { scrollbarGutter: "stable" } : {}) }}
            // Focus stays on the trigger, and a menu or dialog holding this select must not see the press
            // as an outside click (its document listener would unmount us before the option's click).
            onMouseDown={(event) => { event.preventDefault(); event.stopPropagation(); }}
            // React events cross portals: a click here would otherwise reach the select's React ancestors
            // (a row that toggles on click, say) although the list is not inside them in the page.
            onClick={(event) => event.stopPropagation()}>
            {shown.map((option, index) => (
              <div
                key={option.value}
                id={optionId(index)}
                role="option"
                aria-selected={option.value === value}
                aria-disabled={option.disabled || undefined}
                data-value={option.value}
                className={cn(OPTION, index === active && !option.disabled && "bg-surface-0")}
                onMouseEnter={() => { if (!option.disabled) setActive(index); }}
                onClick={() => pick(option)}
              >
                {option.description ? (
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{option.label}</span>
                    <span className="truncate text-[0.7rem] text-subtext-0">{option.description}</span>
                  </span>
                ) : <span className="min-w-0 truncate">{option.label}</span>}
                {option.value === value && <span aria-hidden="true" className="shrink-0 text-accent">✓</span>}
              </div>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
