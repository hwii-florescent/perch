/**
 * xtermSetup.ts — one place that decides how a perch terminal behaves, shared
 * by `views/Terminal.tsx` (plain shell) and `views/AgentCliTerminal.tsx` (CLI
 * mode's `claude --resume` / `codex` PTY).
 *
 * The goal is *emulator parity*: a pane here should render what the same
 * command renders in the user's own terminal. Both views used to hand-roll a
 * four-option `new Terminal({...})`, and the options they didn't set were the
 * bug:
 *
 *  1. `convertEol: true` rewrote every bare `\n` from the PTY into `\r\n`.
 *     Right for a dumb log pane, catastrophic for a full-screen TUI: the
 *     agent CLIs paint with absolute cursor moves and bare line feeds, so an
 *     implicit carriage return drags subsequent writes back to column 0 and
 *     rows land on top of each other. A real terminal never does this.
 *  2. Sizing followed a `window` resize listener, which never fires for the
 *     resizes that actually happen (dockview splitter drags, sidebar toggles),
 *     so the emulator kept whatever grid it was born with.
 *
 * ## Colours and font are the user's, not perch's
 *
 * An earlier pass synthesised an ANSI ramp from perch's UI theme tokens. That
 * was wrong on its face: the thing in this pane is the same `claude`/`codex`
 * the user runs in iTerm2, and its output is coloured by the *terminal's*
 * palette — substituting perch's palette silently restyles the agent's UI
 * into colours it never chose. `terminalProfile` now carries the user's real
 * iTerm2 profile (see `iterm_profile.rs`), and anything it doesn't specify
 * falls through to **xterm.js's own defaults**, never to a perch token.
 *
 * ## Scaling instead of reflowing
 *
 * The agent TUIs assume a conventional terminal width; below it they wrap
 * their panels and the layout falls apart. So a narrow pane shrinks the
 * *font* to keep `MIN_COLS` columns rather than handing the CLI fewer columns
 * — the pane gets smaller text showing the same layout, instead of a
 * correctly-sized but broken one. See `fitWithScaling`.
 *
 * ## WebGL, as Orca does
 *
 * The WebGL renderer draws box-drawing and block characters itself, pixel-
 * aligned to the cell grid, so TUI borders and tables join up instead of
 * showing the font's gaps. It is also the cheap one: the DOM renderer
 * rebuilds a span per styled cell on every repaint, and a colourful TUI
 * redrawing peaked WebKit's physical footprint at ~625-940 MB where WebGL
 * peaked under 210 MB (`e2e/memory/memory.mjs`). A lost context is replaced, not
 * left on DOM. A canvas leaves `.xterm-rows` empty, and the e2e specs
 * read terminal text from it, so automation (`navigator.webdriver`) keeps
 * the DOM renderer. Browsers cap live WebGL contexts (~16), so a terminal
 * with no box on screen (parked, or an inactive Dockview tab) drops its
 * context.
 */
import { Terminal, type ITerminalOptions, type ITheme } from "@xterm/xterm";
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { openTerminalLink } from "./links";
import { WebglAddon } from "@xterm/addon-webgl";
import type { TerminalProfile } from "@perch/shared";
import { parseOsc52 } from "./osc52";
import { usePerchStore } from "./store";
import { scrollbarWidth } from "./components/ui/scrollbar";
import { onZoom, zoomFactor } from "./zoom";
import { attachTerminalTuiWheel } from "./terminalTuiWheel";
import { socket } from "./ws";
import { attachTerminalContext } from "./contextBridge";
import { attachCommandMarks } from "./commandMarks";

/**
 * Classify input without guessing from bytes (a paste can contain any escape
 * sequence). Only one viewer should answer terminal queries, but all may type.
 */
export function onTerminalInput(term: Terminal, listener: (data: string, user: boolean) => void) {
  // ponytail: pinned xterm 6.1 private event fires synchronously before onData,
  // including paste and SGR mouse input. Replace with a public source flag if
  // xterm adds one; a missing hook falls back to exclusive input in the caller.
  // SAFETY: this optional private event is present in the exact pinned xterm;
  // tracksUserInput disables shared input if an upgrade removes it.
  const core = (term as unknown as {
    _core?: { coreService?: { onUserInput?: (listener: () => void) => { dispose(): void } } };
  })._core?.coreService;
  let user = false;
  const source = core?.onUserInput?.(() => { user = true; });
  const data = term.onData((value) => {
    const wasUser = user;
    user = false;
    listener(value, wasUser);
  });
  return { tracksUserInput: !!source, dispose: () => { source?.dispose(); data.dispose(); } };
}

/** Left button press/release in an SGR mouse report (`CSI < b ; x ; y M|m`). Motion and wheel are not. */
export const isLeftMouseButton = (data: string) => {
  const report = /^\x1b\[<(\d+);\d+;\d+([Mm])$/.exec(data);
  return report !== null && (Number(report[1]) & 0b1100011) === 0;
};

/** A click on a link that goes to the program, not to the link: the program reports the mouse (vim, tmux, htop) and the
 * click is plain (Shift keeps the click for the terminal, as xterm does). Cmd/Ctrl-click opens the link whatever the program
 * does. */
export const linkClickIsProgram = (mouseTrackingMode: string, event: Pick<MouseEvent, "metaKey" | "ctrlKey" | "shiftKey">) =>
  mouseTrackingMode !== "none" && !event.metaKey && !event.ctrlKey && !event.shiftKey;

/** Drops the left click that opens a terminal link (its press and release) from what reaches the app: a Cmd/Ctrl-click
 * on a link. A plain click on a link stays the program's own (`linkClickIsProgram`), so it is not dropped. */
export function linkClickFilter() {
  let over = false;
  let command = false;
  let swallowing = false;
  return {
    enter: () => { over = true; },
    leave: () => { over = false; },
    /** Whether Cmd/Ctrl is held for the press that is coming. */
    held: (meta: boolean) => { command = meta; },
    swallows(data: string): boolean {
      if (!isLeftMouseButton(data)) return false;
      if (data.endsWith("M")) return (swallowing = over && command);
      const was = swallowing;
      swallowing = false;
      return was;
    },
  };
}

export const MAX_PENDING_TERMINAL_BYTES = 16 * 1024 * 1024;

/** Columns the layout is kept at by scaling the font down. 80 is what the
 * agent CLIs (and essentially every TUI) treat as the minimum sane width. */
const MIN_COLS = 80;

/** Font size floor. Past this, shrinking further is unreadable, so a very
 * narrow pane (a phone) is allowed to fall back to ordinary reflow. */
const MIN_FONT_PX = 7;

/** Used only when the server couldn't read a terminal profile. Generic
 * monospace stack — not a perch-specific choice. */
const FALLBACK_FONT_FAMILY =
  'Menlo, Monaco, "Courier New", "DejaVu Sans Mono", "Liberation Mono", Consolas, monospace';
const FALLBACK_FONT_SIZE = 13;

/** The value that used to be hardcoded here, and is still what an absent /
 * invalid `settings.terminalScrollback` resolves to — an existing settings
 * file (no such field yet) must behave exactly as before. */
export const DEFAULT_SCROLLBACK = 10000;
/** xterm.js allocates scrollback eagerly (it's a ring buffer sized up front),
 * so an unbounded value from settings is a real browser-OOM vector, not just
 * a theoretical one. These bounds are generous on both ends: 100 lines is
 * still a usable pane, 200000 is far more than anyone scrolls back through
 * but nowhere near enough rows to be a meaningful allocation on its own. */
export const MIN_SCROLLBACK = 100;
export const MAX_SCROLLBACK = 200000;

/**
 * Clamp a candidate `terminalScrollback` setting to a sane range. Pure and
 * exported so it's unit-testable without constructing a Terminal.
 *
 * Absent, `NaN`, non-finite, or otherwise not-a-number input all resolve to
 * `DEFAULT_SCROLLBACK` — the exact value this file used to hardcode — rather
 * than being clamped into range, so a settings file that predates this field
 * (or a corrupt one) reproduces today's behaviour exactly instead of silently
 * becoming `MIN_SCROLLBACK`.
 */
export function clampScrollback(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return DEFAULT_SCROLLBACK;
  }
  return Math.min(MAX_SCROLLBACK, Math.max(MIN_SCROLLBACK, Math.floor(value)));
}

/**
 * Pick which of the profile's palettes to render with, given whether the OS
 * is currently in dark mode. Pure and exported so it's unit-testable without
 * `matchMedia` or a DOM.
 *
 * `themeDark`/`themeLight` only exist on terminals that define appearance-
 * specific palettes (iTerm2's `(Light)`/`(Dark)` profile variants, Ghostty's
 * light/dark pair) — the common case is a single palette, so an empty object
 * is treated exactly like an absent one and `theme` stays the fallback,
 * exactly as it was before these fields existed.
 */
export function selectTerminalTheme(
  profile: TerminalProfile | null | undefined,
  isDark: boolean,
): Record<string, string> | undefined {
  const scoped = isDark ? profile?.themeDark : profile?.themeLight;
  if (scoped && Object.keys(scoped).length > 0) return scoped;
  if (profile?.theme && Object.keys(profile.theme).length > 0) return profile.theme;
  return undefined;
}

export interface PerchTerminal {
  term: Terminal;
  /** Re-measure the container, rescale the font if needed, and resize the
   * emulator to match. Returns the new `{cols, rows}` when they changed, else
   * null — callers use that to avoid spamming `terminal.resize`. */
  fit: () => { cols: number; rows: number } | null;
  /** Take the PTY's size (a view that doesn't own it); the next `fit` then
   * reports any difference. */
  follow: (cols: number, rows: number) => void;
  dispose: () => void;
}

/**
 * Build a terminal attached to `container` and keep it fitted to it.
 *
 * `onResize` fires only when the fitted grid actually changes, and is what
 * should be forwarded to the PTY.
 */
/** The live terminals by the element they draw in, so a mod can read one's text (`api.readTerminal`). */
const liveTerminals = new Map<HTMLElement, Terminal>();

/** Both Option keys act as Alt for auto and on. For left and right only that one does, through `optionAsAltInput`; xterm's own switch stays off so the other key still types the layout's characters. */
const optionIsMeta = (mode: string | undefined) => mode !== "off" && mode !== "left" && mode !== "right";

const SHIFTED_DIGITS = ")!@#$%^&*(";
const PUNCTUATION: Record<string, [string, string]> = {
  Minus: ["-", "_"], Equal: ["=", "+"], BracketLeft: ["[", "{"], BracketRight: ["]", "}"], Backslash: ["\\", "|"],
  Semicolon: [";", ":"], Quote: ["'", '"'], Comma: [",", "<"], Period: [".", ">"], Slash: ["/", "?"], Backquote: ["`", "~"],
};
const heldAlt = { AltLeft: false, AltRight: false };

/** With optionAsAlt "left" or "right": the bytes (ESC, then the key's base character) for a key typed while that Option key is held, else undefined and xterm handles the key. Feed it every key event the terminal sees, so it knows which Option is down. */
export function optionAsAltInput(e: KeyboardEvent): string | undefined {
  if (e.code === "AltLeft" || e.code === "AltRight") heldAlt[e.code] = e.type === "keydown";
  if (!e.altKey) heldAlt.AltLeft = heldAlt.AltRight = false;
  const mode = usePerchStore.getState().settings?.optionAsAlt;
  if ((mode !== "left" && mode !== "right") || e.type !== "keydown" || !e.altKey || e.ctrlKey || e.metaKey) return undefined;
  if (!heldAlt[mode === "left" ? "AltLeft" : "AltRight"]) return undefined;
  // The layout's own character for this key is the very thing Option rewrote, so go by the physical key.
  const letter = /^Key([A-Z])$/.exec(e.code)?.[1];
  const digit = /^Digit([0-9])$/.exec(e.code)?.[1];
  const base = letter ? (e.shiftKey ? letter : letter.toLowerCase()) : digit ? (e.shiftKey ? SHIFTED_DIGITS[+digit] : digit) : PUNCTUATION[e.code]?.[e.shiftKey ? 1 : 0];
  return base === undefined ? undefined : `\x1b${base}`;
}

/** settings.minimumContrast (1 to 21; 1 leaves the program's colors alone). */
const clampContrast = (ratio: number | undefined) => (Number.isFinite(ratio) ? Math.min(21, Math.max(1, ratio!)) : 1);

/** The terminal settings that apply to terminals already open (contrast, the scroll thumb), kept in step with the store once any terminal exists. */
let watchingSettings = false;
function watchTerminalSettings() {
  if (watchingSettings) return;
  watchingSettings = true;
  let seen = "";
  const apply = () => {
    const settings = usePerchStore.getState().settings;
    const key = `${settings?.minimumContrast}|${settings?.paneScrollbars}|${settings?.optionAsAlt}|${settings?.terminalPadding}|${settings?.terminalOpacity}`;
    if (key === seen) return;
    seen = key;
    document.documentElement.classList.toggle("no-pane-scrollbars", settings?.paneScrollbars === false);
    // The page-wide default; a layout's own look sets the same variables lower down and wins there.
    const [padX, padY] = settings?.terminalPadding ?? [0, 0];
    const style = document.documentElement.style;
    if (padX || padY) style.setProperty("--terminal-padding", `${padY}px ${padX}px`);
    else style.removeProperty("--terminal-padding");
    const opacity = settings?.terminalOpacity ?? 1;
    if (opacity < 1) style.setProperty("--terminal-opacity", String(opacity));
    else style.removeProperty("--terminal-opacity");
    for (const term of liveTerminals.values()) {
      term.options.minimumContrastRatio = clampContrast(settings?.minimumContrast);
      term.options.macOptionIsMeta = optionIsMeta(settings?.optionAsAlt);
    }
  };
  usePerchStore.subscribe(apply);
  apply();
}

const liveTerminalIn = (root: Element) => {
  const host = [...liveTerminals.keys()].find((container) => root === container || root.contains(container));
  return host && liveTerminals.get(host);
};

/** What is selected in the terminal drawn in or under `root` ("" when nothing, null when none is drawn there). */
export const terminalSelection = (root: Element): string | null => liveTerminalIn(root)?.getSelection() ?? null;

/** Pastes `text` into the terminal in or under `root` as typing would (bracketed when the program asked); false when none is drawn there. */
export function pasteIntoTerminal(root: Element, text: string): boolean {
  const term = liveTerminalIn(root);
  term?.paste(text);
  return !!term;
}

/** Moves the view of the terminal in or under `root` (not the program): `lines` or `pages` (negative: toward history), or `to` the top or bottom. False when none is drawn there. */
export function scrollTerminal(root: Element, by: { lines?: number; pages?: number; to?: "top" | "bottom" }): boolean {
  const term = liveTerminalIn(root);
  if (!term) return false;
  if (by.to === "top") term.scrollToTop();
  else if (by.to === "bottom") term.scrollToBottom();
  else if (by.pages !== undefined) term.scrollLines(Math.round(by.pages * term.rows));
  else term.scrollLines(by.lines ?? 0);
  return true;
}

/** The last `lines` lines (screen and scrollback, trailing blanks dropped) of the terminal drawn in or under `root`. */
export function terminalText(root: Element, lines = 50): string | null {
  const term = liveTerminalIn(root);
  if (!term) return null;
  const buffer = term.buffer.active;
  const out: string[] = [];
  const wanted = Math.max(1, Math.min(lines, 5000));
  for (let y = buffer.length - 1; y >= 0 && out.length < wanted; y--) {
    let line = buffer.getLine(y);
    let text = line?.translateToString(true) ?? "";
    // A wrapped row continues the one above it: join them into one line.
    while (line?.isWrapped && y > 0) {
      line = buffer.getLine(--y);
      text = (line?.translateToString(false) ?? "") + text;
    }
    // Blank rows under the last output are the empty screen, not lines.
    if (out.length || text.trim()) out.unshift(text);
  }
  return out.join("\n");
}

export function createPerchTerminal(
  container: HTMLElement,
  onResize: (cols: number, rows: number) => void,
  profile?: TerminalProfile | null,
  /** False while the view follows a PTY size it doesn't own. */
  shouldFit: () => boolean = () => true,
  contextSessionId?: string,
): PerchTerminal {
  // The profile's font is the one the user's TUIs are designed around — for a
  // Nerd Font (powerline glyphs, icons) a substitute renders the wrong glyph
  // at the wrong width and knocks every following column out of alignment.
  // The generic stack is appended, never prepended, so it is only reached for
  // codepoints the chosen font lacks.
  const profileFontSize = profile?.fontSize ?? FALLBACK_FONT_SIZE;
  // The profile's size times the zoom (`zoom.ts`): the "base" the fit-by-scaling below shrinks from.
  const scaled = () => Math.round(profileFontSize * zoomFactor() * 10) / 10;
  let baseFontSize = scaled();
  const fontFamily = profile?.fontFamily
    ? `"${profile.fontFamily}", ${FALLBACK_FONT_FAMILY}`
    : FALLBACK_FONT_FAMILY;

  const options: ITerminalOptions = {
    // See the module header: an emulator must not synthesise carriage
    // returns. The pty is in ONLCR mode already, so real newlines arrive as
    // `\r\n` on their own.
    convertEol: false,
    fontSize: baseFontSize,
    fontFamily,
    // 1.0 = exactly the font's own line box, which is what a native terminal
    // uses. Anything larger breaks box-drawing characters into dashes.
    lineHeight: 1.0,
    letterSpacing: 0,
    // Driven by settings.terminalScrollback (Settings → Terminal), clamped
    // client-side — see clampScrollback's doc comment for why. Reading the
    // store directly here (rather than threading it through every caller)
    // keeps `createPerchTerminal` the single place a Terminal is built.
    scrollback: clampScrollback(usePerchStore.getState().settings?.terminalScrollback),
    minimumContrastRatio: clampContrast(usePerchStore.getState().settings?.minimumContrast),
    // iTerm2's "Esc+" behaviour — what makes Alt+B / Alt+F / Alt+Backspace
    // word motion work in the CLIs' composers.
    macOptionIsMeta: optionIsMeta(usePerchStore.getState().settings?.optionAsAlt),
    macOptionClickForcesSelection: true,
    drawBoldTextInBrightColors: true,
    allowProposedApi: true, // required by the Unicode 11 addon
    // Answer the CLIs' `CSI ? u` query like Ghostty does, so Ctrl+Enter,
    // Shift+Enter and friends arrive distinct from Enter once a CLI opts in.
    // Shells that never opt in still get plain `\r`.
    vtExtensions: { kittyKeyboard: true },
    // Same thin scrollbar as the app, overlaid at the surface edge by
    // terminal.css. It must not reserve a second gutter in the cell grid.
    scrollbar: { width: scrollbarWidth() },
  };
  // Cursor shape/blink: same discipline as the palette below. Only set when
  // the profile actually says something; absent means "leave xterm's own
  // default alone" rather than perch imposing block/no-blink of its own.
  if (profile?.cursorStyle) options.cursorStyle = profile.cursorStyle;
  if (profile?.cursorBlink !== undefined) options.cursorBlink = profile.cursorBlink;

  // Light/dark palette selection. `matchMedia` is guarded because this file
  // is unit-tested under vitest's default "node" environment (no DOM) — see
  // xtermSetup.test.ts, which only exercises the pure helpers above and never
  // calls this function. Only set `theme` when there is something real to
  // say: passing `{}` is not the same as passing nothing to xterm, and the
  // point is to leave its defaults alone rather than half-override them.
  const mql: MediaQueryList | null =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;
  const initialTheme = selectTerminalTheme(profile, mql?.matches ?? false);
  if (initialTheme) options.theme = initialTheme as ITheme;

  const term = new Terminal(options);
  // ponytail: xterm 6.1.0-beta's WriteBuffer.flushSync (run by every resize)
  // loops `while (chunk = buffer.shift())`, so a queued "" ends the loop and
  // it, its callback and every write queued after it are dropped: an empty
  // replay's callback never fired and its shell sat on "Opening shell…". An
  // empty Uint8Array is truthy and parses to nothing, keeping write order.
  // Drop this once xterm's flushSync checks `!== undefined`.
  const write = term.write.bind(term);
  // ponytail: pinned xterm's flushSync also replays the consumed prefix when
  // its async parser yields. Retire parsed slots before client callbacks (a
  // replay callback can itself request a fit). Remove when upstream's flush
  // starts at _bufferOffset instead of replaying the whole queue.
  // SAFETY: these queue fields belong to the exact pinned xterm 6.1 build;
  // callback identity guards access and the interrupted-write regression
  // detects an incompatible layout on upgrades.
  const writeBuffer = (term as unknown as {
    _core?: { _writeBuffer?: {
      _bufferOffset: number;
      _writeBuffer: (string | Uint8Array)[];
      _callbacks: ((() => void) | undefined)[];
    } };
  })._core?._writeBuffer;
  let writeCallbacks = 0;
  let pendingBytes = 0;
  let overloaded = false;
  term.write = (data, callback) => {
    if (overloaded) return;
    // JS strings occupy up to two bytes per code unit. Release only after
    // xterm parses the write, not when the WebSocket delivers it.
    const bytes = typeof data === "string" ? data.length * 2 : data.byteLength;
    if (pendingBytes + bytes > MAX_PENDING_TERMINAL_BYTES) {
      overloaded = true;
      socket.recoverTerminalStream();
      return;
    }
    pendingBytes += bytes;
    const parsed = () => {
      // Async parsing leaves the current entry in the arrays; flushSync has
      // already shifted it out. Identity distinguishes the two without moving
      // indices underneath the parser. Empty bytes are truthy, unlike "".
      if (Array.isArray(writeBuffer?._writeBuffer) && writeBuffer?._callbacks?.[writeBuffer._bufferOffset] === parsed) {
        writeBuffer._writeBuffer[writeBuffer._bufferOffset] = new Uint8Array(0);
        writeBuffer._callbacks[writeBuffer._bufferOffset] = undefined;
      }
      pendingBytes -= bytes;
      writeCallbacks++;
      try { callback?.(); }
      finally { writeCallbacks--; }
    };
    write(data.length ? data : new Uint8Array(0), parsed);
  };

  // Re-apply on OS appearance change so an already-open terminal picks up
  // the other palette live rather than only at next mount.
  const handleSchemeChange = (event: MediaQueryListEvent): void => {
    const theme = selectTerminalTheme(profile, event.matches);
    // `{}` here (not `undefined`) matches xterm's own DEFAULT_OPTIONS.theme,
    // so "nothing to say" reproduces the exact value xterm would have used
    // had `theme` never been set in the constructor options.
    term.options.theme = (theme ?? {}) as ITheme;
  };
  mql?.addEventListener("change", handleSchemeChange);

  // FitAddon always deducts scrollbar.width, even though our scrollbar
  // overlays the surface. Use xterm's public cell dimensions to fit the full
  // box; only a fractional-cell remainder should be left at the edge.
  function fitGrid(): void {
    const cell = term.dimensions?.css.cell;
    if (!cell || !(cell.width > 0 && cell.height > 0)) return;
    term.resize(
      Math.max(2, Math.floor(container.clientWidth / cell.width)),
      Math.max(1, Math.floor(container.clientHeight / cell.height)),
    );
  }

  // Unicode 11 width tables. Without this xterm uses its built-in Unicode 6
  // tables, which report the wrong width for most emoji and several
  // box-drawing/powerline ranges the agent CLIs use — and one wrong width
  // shifts the rest of the line by a cell.
  try {
    term.loadAddon(new Unicode11Addon());
    term.unicode.activeVersion = "11";
  } catch {
    // Proposed-API addon; a version skew shouldn't take the pane down.
  }

  // Clickable links (plain URLs and OSC 8 hyperlinks): a click opens where Settings > General > Browser
  // says (Perch by default), Shift+click the other place, Cmd/Ctrl+click the OS browser (links.ts). Opening directly (no confirmation dialog) is deliberate:
  // a click is itself the explicit user action, exactly like clicking a link
  // in iTerm2 or any other terminal — the CLIs' own output already contains
  // URLs a user is expected to open (docs, PR links, etc.), and interposing a
  // confirm() on every click would be friction with no real protection (the
  // same URL is right there in the scrollback either way).
  // xterm drops an OSC 8 link whose scheme is not http(s) unless this is set; agents link local files
  // (file:// URLs, or a bare /path) and openTerminalLink decides what is safe to open.
  // A TUI that reports the mouse (pi's fullscreen mode, htop, …) has a plain click, as in vim or tmux; Cmd/Ctrl-click
  // opens the link and is not reported, so the TUI never opens it itself in the OS default app.
  const link = linkClickFilter();
  const hover = { hover: link.enter, leave: link.leave };
  // The host of the session this terminal belongs to, read at click time; unknown is not local.
  const openLink = (event: MouseEvent, uri: string) => {
    // A program that reports the mouse has this click; Cmd/Ctrl-click opens the link anyway.
    if (linkClickIsProgram(term.modes.mouseTrackingMode, event)) return;
    // A drag across the link selects its text (xterm still reports the release on the link): not a click.
    if (!event.metaKey && !event.ctrlKey && term.hasSelection()) return;
    openTerminalLink(event, uri, usePerchStore.getState().sessions.find((s) => s.id === contextSessionId)?.hostId);
  };
  // Cmd/Ctrl as the press went down, before xterm reports it: only then does the click leave the program.
  container.addEventListener("mousedown", (event) => link.held(event.metaKey || event.ctrlKey), true);
  term.options.linkHandler = { allowNonHttpProtocols: true, activate: openLink, ...hover };
  term.loadAddon(new WebLinksAddon(openLink, hover));
  const onData = term.onData.bind(term);
  const filtered: Terminal["onData"] = (listener) => onData((data) => { if (!link.swallows(data)) listener(data); });
  Object.defineProperty(term, "onData", { value: filtered });

  // OSC 52 clipboard write. `vim "+y`, tmux copy-mode and many TUIs emit this
  // to push a yank into the *system* clipboard rather than relying on the
  // terminal's own mouse-selection clipboard; without a handler xterm has
  // nothing registered for OSC 52 and silently drops it. Only the write
  // direction is implemented — see osc52.ts's header for why read (`?`) is
  // refused rather than answered.
  //
  // Errors (parse failures, unsupported targets, an oversized payload, or a
  // `navigator.clipboard.writeText` rejection — which happens routinely: the
  // Clipboard API needs a secure context and, in most browsers, a recent user
  // gesture, and a PTY write is neither) must never throw back into xterm's
  // parser or spam the console once per rejected write. All are swallowed;
  // the return value is always `true` so the escape sequence itself is
  // consumed instead of falling through and rendering as garbage text.
  term.parser.registerOscHandler(52, (data) => {
    const result = parseOsc52(data);
    if (result.kind === "write" && usePerchStore.getState().settings?.clipboardWrite !== false) {
      navigator.clipboard?.writeText(result.text).catch(() => {
        // Swallow: a rejected clipboard write (no secure context, no recent
        // gesture, permission denied) is not something the pane can recover
        // from or usefully surface, and the alternative — throwing — would
        // take down xterm's parser for every subsequent write too.
      });
    }
    // read-ignored / unsupported-target / too-large / invalid: nothing to do,
    // by design (see osc52.ts). Always report handled so xterm doesn't print
    // the raw sequence as text.
    return true;
  });

  term.open(container);
  const stopTuiWheel = attachTerminalTuiWheel(term);

  // xterm 6.1's touch Gesture preventDefaults touchstart/touchend, so the browser never
  // synthesizes the mousedown xterm focuses on: a tap on a phone left the keyboard closed.
  // A touch that stays put is a tap; focus inside its own gesture so iOS opens the keyboard.
  let tap: { x: number; y: number; at: number } | null = null;
  const tapStart = (event: TouchEvent) => {
    const touch = event.touches[0];
    tap = event.touches.length === 1 && touch ? { x: touch.clientX, y: touch.clientY, at: event.timeStamp } : null;
  };
  const tapEnd = (event: TouchEvent) => {
    const touch = event.changedTouches[0];
    if (tap && touch && Math.hypot(touch.clientX - tap.x, touch.clientY - tap.y) < 10 && event.timeStamp - tap.at < 500) term.focus();
    tap = null;
  };
  container.addEventListener("touchstart", tapStart, { passive: true });
  container.addEventListener("touchend", tapEnd, { passive: true });

  // macOS can consume Ctrl+Return as a contextual-menu shortcut before WebKit
  // dispatches keydown. The page gets contextmenu (without ctrlKey) and Enter
  // keyup only. Recover that missing press, not a new PTY encoding or shortcut.
  // ponytail: recovery waits for keyup, so this native path has no auto-repeat;
  // a native contextMenuKeyDown override would be needed for press-time input.
  const keySurface = term.element;
  let enterDown = false;
  let ctrlDown = false;
  let menuPending = false;
  let menuCtrl = false;
  const nativeMenuKeys = /Macintosh.*AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\//.test(navigator.userAgent);
  const resetMenuKey = () => { enterDown = ctrlDown = menuPending = menuCtrl = false; };
  const trackMenuKey = (event: KeyboardEvent) => {
    ctrlDown = event.ctrlKey;
    if (event.key === "Enter") enterDown = true;
    menuPending = menuCtrl = false;
  };
  const trackMenu = () => {
    menuPending = !enterDown && document.activeElement === term.textarea;
    menuCtrl = ctrlDown;
  };
  const recoverMenuKey = (event: KeyboardEvent) => {
    ctrlDown = event.ctrlKey;
    if (event.key !== "Enter") return;
    const textarea = term.textarea;
    if (textarea && menuPending && !enterDown && (menuCtrl || event.ctrlKey) && !event.isComposing && document.activeElement === textarea) {
      const press = new KeyboardEvent("keydown", {
        key: "Enter", code: event.code, ctrlKey: true, shiftKey: event.shiftKey,
        altKey: event.altKey, metaKey: event.metaKey, bubbles: true, cancelable: true,
      });
      // The legacy xterm encoder uses these even where KeyboardEventInit ignores them.
      Object.defineProperties(press, { keyCode: { value: 13 }, which: { value: 13 } });
      textarea.dispatchEvent(press);
    }
    enterDown = menuPending = menuCtrl = false;
  };
  if (nativeMenuKeys && keySurface) {
    // Parent capture runs before xterm's textarea keyup, preserving press/release order.
    keySurface.addEventListener("keydown", trackMenuKey, true);
    // Keyboard context menus target the mouse location (even the sidebar),
    // not the focused textarea. Only that textarea may claim the later Enter release.
    document.addEventListener("contextmenu", trackMenu, true);
    keySurface.addEventListener("keyup", recoverMenuKey, true);
    keySurface.addEventListener("focusout", resetMenuKey);
  }

  // Event-tap IMEs (Vietnamese Telex auto-restore) post one key event carrying a
  // multi-character string. xterm forwards only its first char from keypress and
  // then ignores the full `input` event (`_keyPressHandled`, or `composed` while
  // a keydown is open), truncating `text` to `t`. Send what keypress didn't.
  // See docs/IME-MULTICHAR-INPUT.md. Single chars and real composition are untouched.
  let keypressSent = "";
  const keypressKey = term.onKey(({ key, domEvent }) => { if (domEvent.type === "keypress") keypressSent = key; });
  const resetKeypress = () => { keypressSent = ""; };
  const multiCharInput = (event: Event) => {
    const { data, inputType, isComposing } = event as InputEvent;
    const sent = keypressSent;
    keypressSent = "";
    if (inputType !== "insertText" || isComposing || !data || data.length < 2 || term.options.disableStdin) return;
    event.stopImmediatePropagation();
    term.input(sent && data.startsWith(sent) ? data.slice(sent.length) : data);
  };
  keySurface?.addEventListener("keydown", resetKeypress, true);
  keySurface?.addEventListener("input", multiCharInput, true);

  // xterm 5.5's Viewport schedules constructor/reset callbacks without
  // cancelling them on dispose. A short-lived Dockview pane can disappear
  // before those callbacks run and they then read a destroyed renderer.
  // Keep this compatibility guard local to the pinned 5.x viewport API;
  // do not defer disposal or retain detached terminal buffers.
  let disposed = false;
  // SAFETY: this optional private path is the pinned xterm 5.x viewport;
  // the runtime method check below excludes versions without that legacy API.
  const viewport = (term as unknown as { _core?: { viewport?: { syncScrollArea: (immediate?: boolean) => void } } })._core?.viewport;
  if (viewport?.syncScrollArea) {
    const sync = viewport.syncScrollArea.bind(viewport);
    viewport.syncScrollArea = (immediate) => { if (!disposed) sync(immediate); };
  }

  let webgl: WebglAddon | null = null;
  let onScreen = false;
  let losses: number[] = [];
  const attachWebgl = (): void => {
    if (webgl || !onScreen || disposed || navigator.webdriver) return;
    const addon = new WebglAddon();
    try {
      addon.onContextLoss(() => {
        addon.dispose();
        if (webgl !== addon) return;
        webgl = null;
        // A lost context (GPU reset, sleep/wake) gets a fresh one, not the
        // DOM renderer, whose per-cell spans cost WebKit ~10x the memory on
        // a busy TUI. A GPU losing more than 3 a minute stays on DOM until
        // the terminal is next shown.
        const now = Date.now();
        losses = [...losses.filter((at) => now - at < 60_000), now];
        if (losses.length <= 3) requestAnimationFrame(() => { attachWebgl(); fit(); });
        else fit();
      });
      term.loadAddon(addon);
      webgl = addon;
      // A new canvas starts empty.
      term.refresh(0, term.rows - 1);
    } catch {
      // No WebGL2: xterm has no other renderer than DOM. It registered the
      // addon before activating it, so drop it or every retry leaves one.
      try { addon.dispose(); } catch { /* half-activated */ }
    }
  };
  const dropWebgl = (): void => {
    // SAFETY: the pinned WebGL addon holds a WebGL2 context at this private
    // path; optional access covers inactive or already-disposed renderers.
    const gl = (webgl as unknown as { _renderer?: { _gl?: WebGL2RenderingContext } } | null)?._renderer?._gl;
    webgl?.dispose();
    webgl = null;
    // xterm leaves the context to GC, and browsers cap live ones (~16).
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  };
  // Only a terminal with a box on screen holds a GPU context: a parked one
  // (`terminalKeeper.ts`) and an inactive Dockview tab are detached, and
  // stay mounted, so this can't follow React.
  const visibility = new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)?.isIntersecting ?? false;
    if (!onScreen) return dropWebgl();
    losses = [];
    attachWebgl();
    // Restore the renderer before measuring: DOM and WebGL round cell widths
    // differently. Fitting the temporary DOM renderer on a tab switch sends
    // a narrow grid to the PTY, then a wider one when WebGL comes back.
    fit();
  });
  visibility.observe(container);

  let lastCols = 0;
  let lastRows = 0;
  let fitPending = false;

  /** Advance width of one cell at `baseFontSize`, measured off-terminal.
   *
   * Measuring with a throwaway span rather than by fitting the terminal at
   * base size is the whole point of this being separate: see `fitWithScaling`.
   * Cached because the answer only depends on the font, which never changes
   * for the life of the terminal. */
  let cachedBaseCellWidth = 0;
  function baseCellWidth(): number {
    if (cachedBaseCellWidth > 0) return cachedBaseCellWidth;
    const probe = document.createElement("span");
    probe.style.cssText =
      `position:absolute;visibility:hidden;white-space:pre;top:-9999px;left:-9999px;` +
      `font-family:${fontFamily};font-size:${baseFontSize}px;line-height:1;letter-spacing:0`;
    probe.textContent = "W".repeat(100);
    document.body.appendChild(probe);
    const width = probe.getBoundingClientRect().width / 100;
    probe.remove();
    if (width > 0) cachedBaseCellWidth = width;
    return width;
  }

  /**
   * Fit, shrinking the font rather than surrendering columns.
   *
   * The size is *computed*, then applied once — deliberately not searched for
   * by fitting repeatedly. An earlier version reset the font to base, fitted,
   * then scaled down and fitted again, which meant every resize tick drove
   * `term.resize()` through an intermediate grid the PTY was never told
   * about. Each `resize` reflows xterm's buffer, so the agent's screen was
   * being reflowed to a shape it had not drawn for, mid-repaint — a good way
   * to corrupt a full-screen TUI, and one that would fire hardest during a
   * window drag when resizes come every frame. One measurement, one font
   * assignment, one fit.
   */
  function fitWithScaling(): void {
    const cell = baseCellWidth();
    const available = container.clientWidth;
    let size = baseFontSize;
    if (cell > 0 && available > 0) {
      const perColumnNeeded = available / MIN_COLS;
      if (perColumnNeeded < cell) {
        // Round down to a tenth: undershooting only makes the text slightly
        // smaller, overshooting leaves us a column short of the target.
        size = Math.max(
          MIN_FONT_PX,
          Math.floor(((baseFontSize * perColumnNeeded) / cell) * 10) / 10,
        );
      }
    }
    if (term.options.fontSize !== size) term.options.fontSize = size;
    fitGrid();

    // Renderer/device-pixel rounding can differ from the off-terminal font
    // estimate. Correct once using the *measured* column count. At most two resizes
    // and only when scaling is active — and crucially both are in the same
    // direction, so the buffer is never reflowed through a wider intermediate
    // grid the way the old reset-to-base approach did.
    if (term.cols < MIN_COLS && size > MIN_FONT_PX && term.cols > 0) {
      const corrected = Math.max(
        MIN_FONT_PX,
        Math.floor(((size * term.cols) / MIN_COLS) * 10) / 10,
      );
      if (corrected < size) {
        term.options.fontSize = corrected;
        fitGrid();
      }
    }
  }

  const fit = (): { cols: number; rows: number } | null => {
    // A pane inside a hidden dockview tab measures 0x0. Fitting that yields a
    // degenerate grid, and pushing it to the PTY makes the CLI reflow its
    // whole UI to ~1 column — damage that is done server-side and survives
    // the pane becoming visible again. Skip instead.
    if (disposed || !onScreen || !shouldFit() || container.offsetWidth === 0 || container.offsetHeight === 0) return null;
    // xterm advances its async queue only after a write callback returns.
    // Resizing inside it flushes that queue reentrantly and can drop output
    // appended after the flush. Keep the replay barrier synchronous; defer
    // only its fit until the parser has finished that bookkeeping.
    if (writeCallbacks) {
      if (!fitPending) {
        fitPending = true;
        queueMicrotask(() => { fitPending = false; fit(); });
      }
      return null;
    }
    try {
      fitWithScaling();
    } catch {
      return null;
    }
    const { cols, rows } = term;
    if (cols === lastCols && rows === lastRows) return null;
    lastCols = cols;
    lastRows = rows;
    onResize(cols, rows);
    return { cols, rows };
  };

  // Pick the visible renderer before the first fit too: a new PTY must start
  // at the same grid it will have after IntersectionObserver's first callback.
  const rect = container.getBoundingClientRect();
  onScreen = rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0
    && rect.top < window.innerHeight && rect.left < window.innerWidth;
  if (onScreen) attachWebgl();
  // Fit now, and again once webfonts settle: xterm derives its cell size by
  // measuring the font, so a measurement taken before the profile's font
  // loads is based on the fallback's metrics and leaves the grid slightly off.
  fit();
  if (document.fonts?.ready) void document.fonts.ready.then(() => fit());

  // Track the *container*, not `window` — see the module header. The rAF
  // coalesce matters because ResizeObserver fires per animation frame during
  // a drag, and each accepted fit sends a `terminal.resize` and makes the CLI
  // repaint; without it one splitter drag floods the PTY.
  let frame = 0;
  const observer = new ResizeObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      fit();
    });
  });
  observer.observe(container);

  // Zoom changes the base size: re-measure the cell and fit again.
  const stopZoom = onZoom(() => {
    baseFontSize = scaled();
    cachedBaseCellWidth = 0;
    fit();
  });

  liveTerminals.set(container, term);
  watchTerminalSettings();
  const stopContext = attachTerminalContext(container, term, contextSessionId);
  // Observes OSC 133 output marks only (jump between commands, failed-command ticks); no input is touched.
  const commandMarks = attachCommandMarks(term);
  return {
    term,
    fit,
    follow: (cols, rows) => {
      // `resize` parses already-written output first, at the old size.
      term.resize(cols, rows);
      lastCols = cols;
      lastRows = rows;
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      liveTerminals.delete(container);
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      stopZoom();
      visibility.disconnect();
      dropWebgl();
      mql?.removeEventListener("change", handleSchemeChange);
      stopTuiWheel();
      container.removeEventListener("touchstart", tapStart);
      container.removeEventListener("touchend", tapEnd);
      stopContext();
      commandMarks.dispose();
      keySurface?.removeEventListener("keydown", trackMenuKey, true);
      document.removeEventListener("contextmenu", trackMenu, true);
      keySurface?.removeEventListener("keyup", recoverMenuKey, true);
      keySurface?.removeEventListener("focusout", resetMenuKey);
      keySurface?.removeEventListener("keydown", resetKeypress, true);
      keySurface?.removeEventListener("input", multiCharInput, true);
      keypressKey.dispose();
      term.dispose();
    },
  };
}
