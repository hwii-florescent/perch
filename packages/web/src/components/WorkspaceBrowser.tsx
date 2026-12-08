import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent } from "react";
import type { BrowserDownload, BrowserNotesProps, BrowserToolbarProps } from "@perch/sdk";
import { StockRoute } from "./mod-root";
// The toolbar is the stock screen `stock:browser-toolbar` (or the person's copy); the page, its address draft and the
// suggestions stay this file's.
import BrowserToolbar from "../stock-ui/browser-toolbar/main";
import BrowserNotes from "../stock-ui/browser-notes/main";
import { deleteNotes, listNotes, loadPictures, notesWorkspace, saveNote, sendNotes, shareNotes, useBrowserNotes } from "../browserNotes";
import { BROWSER_COVERS, browserAddressDrafts, browserCall, browserHasFocus, browserId, browserPageKeys, browserPageZooms, browserViewports, fitViewport, nativeBrowser, noteBrowserFocus, onPassthrough, PAGE_ZOOM, passthroughActive, type PageViewport } from "../browserNative";
import { drawerPageKey, useDrawerBrowsers } from "../drawerBrowsers";
import { browserAddress, openExternal, parseUrl, webUrl } from "../links";

/** A page this browser shows: the web only. A local file opens in a file tab (DECISIONS 2026-11-28) and nothing asks a
 * browser tab for one, so a `file:` address a tab or page kept from before (a terminal link opened one here once) is
 * not loaded: the tab opens on an empty bar, and the page never runs. */
const shownUrl = (uri: string) => webUrl(uri);
import { useBrowserPages, safeIcon } from "../browserPages";
import { recordPage, removePage, searchHistory, searchSuggestions, type HistoryEntry } from "../browserHistory";
import { addressRows, type AddressRow } from "../addressSuggestions";
import { usePerchStore } from "../store";
import { useZoom } from "../zoom";

// A profile the person removed (here or in another app) while this one runs: the desktop app closes its pages, whose
// tabs show again in Default, and removes its store and data. ponytail: one removed while the app was closed keeps its
// store; finding it would need the stores' list kept here.
let listedProfiles: string[] | null = null;
usePerchStore.subscribe((state) => {
  const listed = state.settings?.browserProfiles;
  if (!nativeBrowser || !Array.isArray(listed)) return;
  const ids = listed.map((profile) => profile.id);
  for (const gone of (listedProfiles ?? []).filter((id) => !ids.includes(id))) void browserCall("remove_profile", { profile: gone });
  listedProfiles = ids;
});

/** perch's lightweight browser. In the desktop app the page is a native child webview laid
 * over `.host` (`browser.rs`): a real browser, so GitHub and every other site works. Without
 * Tauri (the headless web server) it is a sandboxed iframe, which sites that forbid framing
 * show blank; Open externally is always one click away. */
export function WorkspaceBrowser({ tabId, initialUrl, onUrl, active }: {
  tabId: string;
  /** "" shows an empty address bar (the drawer's browser) and no page until one is entered. */
  initialUrl: string;
  /** Told each address the page reaches, so its owner can keep it. */
  onUrl?: (url: string) => void;
  /** Visible split siblings must not steal focus from the selected pane. */
  active?: boolean;
}) {
  const id = browserId(tabId);
  // After a restart the page it last showed (not the address the tab was opened with) comes back.
  const [start] = useState(() => shownUrl(useBrowserPages.getState().pages[tabId]?.url ?? "") ?? shownUrl(initialUrl) ?? "");
  const [url, setUrl] = useState(start);
  const [draft, setDraft] = useState(() => browserAddressDrafts.get(id)?.value ?? start);
  const [reloads, setReloads] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(-1);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [suggested, setSuggested] = useState<string[]>([]);
  const editing = useRef(false);
  const justFocused = useRef(false);
  const lastVisit = useRef("");
  const lastSent = useRef("");
  const host = useRef<HTMLDivElement>(null);
  const address = useRef<HTMLInputElement | null>(null);
  // The address box is the toolbar screen's; it hands its element here (a swapped copy hands its own).
  const setAddress = useCallback((element: HTMLInputElement | null) => { address.current = element; }, []);
  const selected = useRef(active);
  selected.current = active;
  const focusPending = useRef(active === true);
  const schedulePage = useRef<() => void>(() => {});
  useEffect(() => {
    focusPending.current = active === true;
    schedulePage.current();
  }, [active]);
  const settingsOpen = usePerchStore((s) => s.settingsOpen);
  const icon = useBrowserPages((s) => s.pages[tabId]?.icon);
  const searchEngine = usePerchStore((s) => s.settings?.browserSearchEngine);
  const wantSuggestions = usePerchStore((s) => s.settings?.browserSearchSuggestions === true);
  // Everyday browsing (the desktop app's page): its failed load, Find, its own zoom on top of the app's, and the
  // workspace's downloads (`everyday.rs`).
  const [failure, setFailure] = useState<{ url: string; reason: string } | null>(null);
  // Bumped by Retry: a status answer asked for before it has a failure that Retry already took.
  const retries = useRef(0);
  // `asked` counts the Find key: pressed again while Find is open, the field takes the keyboard back.
  const [find, setFind] = useState<{ query: string; found: boolean | null; asked: number } | null>(null);
  // The page's zoom outlives this view (a drawer page swapped out and back), as its webview does.
  const [pageZoom, setPageZoom] = useState<number>(() => browserPageZooms.get(id) ?? PAGE_ZOOM.normal);
  useEffect(() => { browserPageZooms.set(id, pageZoom); }, [id, pageZoom]);
  // The workspace whose shelf this page's downloads join: a tab's, or a drawer page's.
  const drawerWorkspace = useDrawerBrowsers((s) => s.pages.find((p) => drawerPageKey(p.id) === tabId)?.workspaceId ?? null);
  const shelfWorkspace = useRef<string | null>(null);
  shelfWorkspace.current = notesWorkspace(tabId) ?? drawerWorkspace;
  const [downloads, setDownloads] = useState<BrowserDownload[]>([]);
  const level = PAGE_ZOOM.levels[pageZoom] ?? 1;
  const zoom = useZoom() * level;
  // Its viewport while its row is open: a size of its own, centred and scaled down to fit `.host` (`scale`), and an
  // appearance. Closing the row fills the pane again in the system's appearance.
  const [viewport, setViewport] = useState<PageViewport | null>(() => browserViewports.get(id) ?? null);
  useEffect(() => { if (viewport) browserViewports.set(id, viewport); else browserViewports.delete(id); }, [id, viewport]);
  const [scale, setScale] = useState(1);
  // Its profile, where the core keeps profiles (`everyday.rs`): a made profile's id, kept with the page and given to
  // the desktop app, which makes the view in that profile's store (named stores: macOS 14 and later). One no longer
  // listed is Default; before the settings arrive the kept one is trusted, so a page never loads first in another store.
  const profilesKept = usePerchStore((s) => s.serverInfo?.capabilities?.includes("browser.profiles.v1") === true);
  const madeProfiles = usePerchStore((s) => s.settings?.browserProfiles);
  const chosen = useBrowserPages((s) => s.pages[tabId]?.profile ?? "");
  const profile = chosen && (!Array.isArray(madeProfiles) || madeProfiles.some((p) => p.id === chosen)) ? chosen : "";
  // Whether the app has named stores (macOS 14 and later); unknown until its first status.
  const [named, setNamed] = useState<boolean | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const presentation = useRef({ settingsOpen, zoom, viewport, profile });
  presentation.current = { settingsOpen, zoom, viewport, profile };
  useEffect(() => { schedulePage.current(); }, [settingsOpen, zoom, viewport, profile]);
  useEffect(() => {
    if (!nativeBrowser) return;
    browserPageKeys.set(id, (key) => {
      if (key === "find") setFind((open) => ({ query: open?.query ?? "", found: open?.found ?? null, asked: (open?.asked ?? 0) + 1 }));
      else setPageZoom((at) => (key === "reset" ? PAGE_ZOOM.normal : Math.min(Math.max(at + (key === "in" ? 1 : -1), 0), PAGE_ZOOM.levels.length - 1)));
    });
    return () => { browserPageKeys.delete(id); };
  }, [id]);
  const started = url !== "";
  // Design mode: the page's notes beside it (`stock:browser-notes`). The web has no picker; it lists, edits, shares and
  // sends the notes made in the desktop app's window. Only this computer's workspaces: Context Bridge is local only.
  const notesIn = notesWorkspace(tabId);
  const designable = usePerchStore((s) => notesIn !== null && s.serverInfo?.capabilities?.includes("browser.notes.v1") === true && s.workspaces.some((w) => w.id === notesIn && w.hostId === "local"));
  const [design, setDesign] = useState(false);
  const designing = design && designable && notesIn !== null;
  const notes = useBrowserNotes((s) => (notesIn ? s.notes[notesIn] : undefined));
  const pageId = useBrowserNotes((s) => s.pages[tabId]);
  const pictures = useBrowserNotes((s) => s.pictures);
  const notesError = useBrowserNotes((s) => (notesIn ? s.errors[notesIn] ?? "" : ""));
  useEffect(() => { if (designing) listNotes(notesIn, tabId); }, [designing, notesIn, tabId]);
  const pageNotes = useMemo(() => (notes ?? []).filter((note) => note.pageId === pageId), [notes, pageId]);
  const noteActions = useMemo<BrowserNotesProps["actions"]>(() => {
    const workspace = notesIn ?? "";
    return {
      loadPictures: (noteId) => loadPictures(workspace, noteId),
      save: (note) => saveNote(workspace, tabId, note),
      delete: (noteIds) => deleteNotes(workspace, noteIds),
      share: (noteIds, shared) => shareNotes(workspace, noteIds, shared),
      send: (noteIds) => sendNotes(workspace, noteIds),
      pick: null,
      close: () => setDesign(false),
    };
  }, [notesIn, tabId]);
  const latest = useRef(url);
  latest.current = url;
  const report = useRef(onUrl);
  report.current = onUrl;
  useEffect(() => { if (url) report.current?.(url); }, [url]);
  // The core ranks history as the user types; a slow answer for an older query is dropped.
  const typed = dirty ? draft : "";
  useEffect(() => {
    if (!open) return;
    let live = true;
    void searchHistory(typed).then((found) => { if (live) setHistory(found); });
    return () => { live = false; };
  }, [open, typed]);
  // Engine suggestions (opt-in; the core also refuses addresses) are asked for after a short pause
  // so a burst of typing sends one request, not one per key.
  useEffect(() => {
    if (!open || !wantSuggestions || !typed.trim()) { setSuggested([]); return; }
    let live = true;
    const timer = setTimeout(() => { void searchSuggestions(typed).then((found) => { if (live) setSuggested(found); }); }, 150);
    return () => { live = false; clearTimeout(timer); };
  }, [open, wantSuggestions, typed]);
  const rows = open ? addressRows(typed, history, wantSuggestions ? suggested : [], searchEngine) : [];

  // A page this view opened before it was unmounted (switching drawer tabs) is still there.
  useEffect(() => {
    if (nativeBrowser) void browserCall<string>("url", { id }).then((current) => { if (current) { setUrl(current); if (!editing.current) setDraft(current); } });
  }, [id]);

  // Native: keep the webview on `host`'s rectangle, hidden while covered or unmounted.
  useEffect(() => {
    const el = host.current;
    if (!nativeBrowser || !el || !started) return;
    let last = "";
    // A new page follows the system's appearance, as does a view made again in another profile's store.
    let look = "system";
    let shownProfile: string | null = null;
    let frame = 0;
    let live = true;
    const sync = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const { settingsOpen, zoom, viewport, profile } = presentation.current;
      const hidden = settingsOpen || r.width < 2 || r.height < 2 || document.querySelector(BROWSER_COVERS) !== null || passthroughActive();
      // A viewport's size goes centred in the pane at the zoom that keeps it; neither zoom applies to it.
      const sized = viewport?.width && viewport.height ? fitViewport(r, viewport.width, viewport.height) : null;
      const at = sized ?? { x: r.x, y: r.y, width: r.width, height: r.height, zoom };
      setScale(sized?.zoom ?? 1);
      const next = hidden ? "hidden" : `${at.x},${at.y},${at.width},${at.height},${at.zoom},${profile}`;
      const returning = last === "hidden" && browserHasFocus(id);
      if (next !== last) {
        last = next;
        if (!hidden && shownProfile !== null && profile !== shownProfile) look = "system";
        if (!hidden) shownProfile = profile;
        void (hidden
          ? browserCall("hide", { id })
          : browserCall("show", { id, url: latest.current, x: at.x, y: at.y, width: at.width, height: at.height, zoom: at.zoom, workspace: shelfWorkspace.current, profile: profile || undefined }));
      }
      const appearance = viewport?.appearance ?? "system";
      if (!hidden && appearance !== look) {
        look = appearance;
        void browserCall("appearance", { id, appearance });
      }
      if (!hidden && selected.current !== false && !editing.current && (focusPending.current || returning)) {
        void browserCall("focus", { id }, () => {
          if (!live || selected.current === false || editing.current || presentation.current.settingsOpen || document.querySelector(BROWSER_COVERS) || passthroughActive()) return false;
          const bounds = el.getBoundingClientRect();
          if (bounds.width < 2 || bounds.height < 2) return false;
          focusPending.current = false;
          noteBrowserFocus(id);
          return true;
        });
      }
    };
    const schedule = () => { frame ||= requestAnimationFrame(sync); };
    schedulePage.current = schedule;
    const resize = new ResizeObserver(schedule);
    resize.observe(el);
    const mutations = new MutationObserver(schedule);
    mutations.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    const unpass = onPassthrough(schedule);
    schedule();
    // The address follows the page's own navigation (links, redirects, back).
    // The tab strip and history follow it too: its title and favicon, kept for the next launch.
    const poll = setInterval(() => {
      void (async () => {
        // First: a load that failed before any page came has no address.
        const asked = retries.current;
        const status = await browserCall<{ failure: { url: string; reason: string } | null; downloads: BrowserDownload[]; named?: boolean }>("status", { id, workspace: shelfWorkspace.current });
        if (live && status) { if (asked === retries.current) setFailure(status.failure); setDownloads(status.downloads); setNamed(status.named === true); }
        const current = await browserCall<string>("url", { id });
        if (!current || !live) return;
        if (!editing.current) { setUrl(current); setDraft(current); }
        const info = webUrl(current) ? await browserCall<[string, string]>("info", { id }) : null;
        if (!live || !webUrl(current)) return;
        useBrowserPages.getState().remember(tabId, current, info?.[0], info ? safeIcon(info[1]) : undefined);
        // Once per address or title change, not once per poll.
        const seen = `${current}\n${info?.[0] ?? ""}`;
        if (seen !== lastSent.current) recordPage(current, info?.[0] ?? "", lastVisit.current !== current);
        lastSent.current = seen;
        lastVisit.current = current;
      })();
    }, 1000);
    return () => {
      live = false;
      schedulePage.current = () => {};
      if (frame) cancelAnimationFrame(frame);
      clearInterval(poll);
      resize.disconnect();
      mutations.disconnect();
      unpass();
      window.removeEventListener("resize", schedule);
      void browserCall("hide", { id });
    };
  }, [id, started]);

  useLayoutEffect(() => () => {
    const input = address.current;
    if (input && document.activeElement === input && !browserHasFocus(id)) {
      browserAddressDrafts.set(id, { value: input.value, start: input.selectionStart, end: input.selectionEnd, direction: input.selectionDirection });
    }
  }, [id, active]);

  useEffect(() => {
    const input = address.current;
    if (!active || settingsOpen || !input) return;
    const saved = browserAddressDrafts.get(id);
    if (!started || saved) {
      input.focus();
      if (saved) input.setSelectionRange(saved.start, saved.end, saved.direction ?? undefined);
      focusPending.current = false;
      browserAddressDrafts.delete(id);
    }
  }, [id, active, started, settingsOpen]);

  const go = (target?: string) => {
    const next = target ?? browserAddress(draft, searchEngine);
    if (!next) return;
    setOpen(false);
    setDirty(false);
    setPicked(-1);
    setUrl(next);
    setDraft(next);
    // Before the first address there is no page yet; becoming `started` shows it at `next`.
    if (nativeBrowser && started) void browserCall("go", { id, url: next });
    focusPending.current = true;
    address.current?.blur();
    schedulePage.current();
  };
  const act = (action: "back" | "forward" | "reload" | "retry") => {
    if (nativeBrowser) void browserCall("action", { id, action });
    else if (action === "reload") setReloads((n) => n + 1);
  };
  // The frame can't be asked for its own address, so it may never show perch itself:
  // a script in a same-origin frame could reach the app. (A native page has no IPC.)
  const choose = (row: AddressRow) => go(row.url);
  const own = !nativeBrowser && parseUrl(url)?.origin === window.location.origin;
  const findIn = (query: string, backwards = false) => {
    setFind((now) => ({ asked: now?.asked ?? 1, query, found: null }));
    if (!query) return;
    void browserCall<boolean>("find", { id, query, backwards }).then((found) => {
      // No answer (the page never gave one) says nothing, as the native client does.
      setFind((now) => (now && now.query === query ? { ...now, found } : now));
    });
  };
  const download = (action: "cancel" | "reveal" | "clear", id = 0) => void browserCall("download", { download: id, action, workspace: shelfWorkspace.current });

  return (
    <div className="@container flex min-w-0 flex-1 flex-col [--radius:var(--radius-pane)]" data-testid="workspace-browser" data-browser-id={id}>
      <StockRoute name="browser-toolbar" stock={BrowserToolbar} props={{
        native: nativeBrowser,
        started,
        icon,
        address: {
          ref: setAddress,
          value: draft,
          rows,
          picked,
          onChange: (value: string) => { setDraft(value); setDirty(true); setOpen(true); setPicked(-1); },
          // Like other browsers, focusing selects the whole address. The list opens on typing or ↓, not on focus:
          // it hides the native page, which a plain click into the bar should not do.
          onFocus: (e: FocusEvent<HTMLInputElement>) => { editing.current = true; justFocused.current = true; e.currentTarget.select(); },
          onMouseUp: (e: MouseEvent<HTMLInputElement>) => { if (justFocused.current) e.preventDefault(); justFocused.current = false; },
          onBlur: () => { editing.current = false; setOpen(false); setDirty(false); setPicked(-1); },
          onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
            justFocused.current = false;
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (!open) { setOpen(true); return; }
              if (rows.length === 0) return;
              setPicked((i) => (e.key === "ArrowDown" ? (i + 1) % rows.length : (i <= 0 ? rows.length : i) - 1));
            } else if (e.key === "Escape") {
              if (open && rows.length > 0) { e.preventDefault(); setOpen(false); setPicked(-1); }
              else { setDraft(url); setDirty(false); }
            } else if (e.key === "Enter") {
              e.preventDefault();
              const row = rows[picked];
              if (row) choose(row); else go();
            }
          },
        },
        onChoose: choose,
        onRemove: (row: AddressRow) => { removePage(row.url); setHistory((found) => found.filter((page) => page.url !== row.url)); },
        onBack: () => act("back"),
        onForward: () => act("forward"),
        onReload: () => act("reload"),
        onOpenExternal: () => openExternal(url),
        design: designable ? { on: designing, onToggle: () => setDesign((on) => !on) } : undefined,
        failure: failure && { ...failure, onRetry: () => { retries.current += 1; setFailure(null); act("retry"); } },
        find: find && {
          ...find,
          onChange: (query: string) => findIn(query),
          onNext: () => findIn(find.query),
          onPrevious: () => findIn(find.query, true),
          // The page has the keyboard again.
          onClose: () => { setFind(null); focusPending.current = true; schedulePage.current(); },
        },
        zoom: nativeBrowser ? { level, onReset: () => setPageZoom(PAGE_ZOOM.normal) } : undefined,
        // The desktop has no agents' pages, so no Agent profile; Default's data is not cleared here (it holds Perch's own).
        profile: nativeBrowser && profilesKept ? {
          current: profile,
          open: profileOpen,
          options: [{ id: "", name: "Default" }, ...(named ? madeProfiles ?? [] : [])],
          locked: false,
          named: named !== false,
          canClear: profile !== "",
          onToggle: () => setProfileOpen((open) => !open),
          onPick: (next: string) => useBrowserPages.getState().setProfile(tabId, next),
          onClear: () => { void browserCall("clear_data", { id }); },
        } : undefined,
        viewport: nativeBrowser ? {
          open: viewport !== null,
          width: viewport?.width ?? null,
          height: viewport?.height ?? null,
          appearance: viewport?.appearance ?? "system",
          scale,
          onToggle: () => setViewport((open) => (open ? null : { width: null, height: null, appearance: "system" })),
          onSet: setViewport,
        } : undefined,
        downloads: nativeBrowser ? {
          items: downloads,
          onCancel: (id: number) => { setDownloads((all) => all.map((d) => (d.id === id && d.state === "active" ? { ...d, state: "cancelled" } : d))); download("cancel", id); },
          onReveal: (id: number) => download("reveal", id),
          onClear: () => { setDownloads((all) => all.filter((d) => d.state === "active")); download("clear"); },
        } : undefined,
      } satisfies BrowserToolbarProps} />
      <div className="flex min-h-0 flex-1 @max-[600px]:flex-col">
      <div ref={host} className="host relative min-h-0 min-w-0 flex-1">
        {!started ? (
          <div className="flex h-full items-center justify-center p-6 text-[12px] text-subtext-0">Search or enter an address above to browse.</div>
        ) : nativeBrowser ? null : own ? (
          <div className="p-4 text-[0.85rem] text-subtext-0">perch's own address can't be shown inside perch.</div>
        ) : (
          <iframe
            key={`${url}\n${reloads}`}
            className="absolute inset-0 h-full w-full bg-[#fff] [border:0]"
            src={url}
            title={url}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
            referrerPolicy="no-referrer"
          />
        )}
      </div>
      {designing && (
        <div className="flex min-h-0 w-[300px] shrink-0 @max-[600px]:h-[45%] @max-[600px]:w-full">
          <StockRoute name="browser-notes" stock={BrowserNotes} props={{ notes: pageNotes, picking: false, picked: null, pictures, error: notesError, actions: noteActions } satisfies BrowserNotesProps} />
        </div>
      )}
      </div>
    </div>
  );
}
