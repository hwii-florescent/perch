// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BrowserDownload, BrowserToolbarProps } from "@perch/sdk";
import BrowserToolbar from "./main";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const q = (id: string) => [...host.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
const base: BrowserToolbarProps = {
  native: true,
  started: true,
  icon: undefined,
  address: { ref: () => {}, value: "https://a.test/", rows: [], picked: -1, onChange: () => {}, onFocus: () => {}, onMouseUp: () => {}, onBlur: () => {}, onKeyDown: () => {} },
  onChoose: () => {}, onRemove: () => {}, onBack: () => {}, onForward: () => {}, onReload: () => {}, onOpenExternal: () => {},
};
const draw = (props: Partial<BrowserToolbarProps>) => act(() => root.render(<BrowserToolbar {...base} {...props} />));
const download = (id: number, state: BrowserDownload["state"], more: Partial<BrowserDownload> = {}): BrowserDownload =>
  ({ id, name: `file-${id}.zip`, received: 50, total: 200, state, reason: "", quarantined: state === "done", ...more });

it("draws only its own row until Perch gives it a failure, Find, a zoom or downloads", () => {
  draw({ zoom: { level: 1, onReset: () => {} }, downloads: { items: [], onCancel: () => {}, onReveal: () => {}, onClear: () => {} } });
  expect(q("browser-toolbar")).toHaveLength(1);
  for (const row of ["browser-failure", "browser-find", "browser-downloads", "browser-zoom"]) expect(q(row), row).toHaveLength(0);
});

it("a failed load says why and Retry asks again", () => {
  const onRetry = vi.fn();
  draw({ failure: { url: "https://a.test/form", reason: "Could not connect to the server.", onRetry } });
  expect(q("browser-failure")[0]!.textContent).toContain("Could not connect to the server.");
  act(() => q("browser-retry")[0]!.click());
  expect(onRetry).toHaveBeenCalledOnce();
});

it("Find walks the matches with Enter and Shift-Enter, closes on Escape, and says when there are none", () => {
  const find = { query: "lost", found: false as boolean | null, onChange: vi.fn(), onNext: vi.fn(), onPrevious: vi.fn(), onClose: vi.fn() };
  draw({ find });
  const input = q("browser-find-input")[0] as HTMLInputElement;
  expect(document.activeElement).toBe(input);
  expect(q("browser-find-status")[0]!.textContent).toBe("No matches");
  const key = (init: KeyboardEventInit) => act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init })); });
  key({ key: "Enter" });
  key({ key: "Enter", shiftKey: true });
  key({ key: "Escape" });
  expect([find.onNext.mock.calls.length, find.onPrevious.mock.calls.length, find.onClose.mock.calls.length]).toEqual([1, 1, 1]);
  draw({ find: { ...find, found: null } });
  expect(q("browser-find-status")[0]!.textContent).toBe("");
});

it("Find asked for again takes the keyboard back to its field, its text selected", () => {
  const find = { query: "lost", found: null, asked: 1, onChange: vi.fn(), onNext: vi.fn(), onPrevious: vi.fn(), onClose: vi.fn() };
  draw({ find });
  const input = q("browser-find-input")[0] as HTMLInputElement;
  act(() => (q("browser-find-done")[0] as HTMLButtonElement).focus());
  expect(document.activeElement).not.toBe(input);
  draw({ find: { ...find, asked: 2 } });
  expect(document.activeElement).toBe(input);
  expect([input.selectionStart, input.selectionEnd]).toEqual([0, 4]);
});

it("the profile button names a page's profile, moves it, and clears a profile's data only after the row asks", () => {
  const onPick = vi.fn(), onClear = vi.fn(), onToggle = vi.fn();
  const options = [{ id: "", name: "Default" }, { id: "agent", name: "Agent" }, { id: "w", name: "Work" }];
  const profile = { current: "", open: false, options, locked: false, named: true, onToggle, onPick, onClear };
  draw({ profile });
  expect(q("browser-profile")[0]!.textContent).toBe("");
  expect(q("browser-profile-row")).toHaveLength(0);
  draw({ profile: { ...profile, current: "w", open: true } });
  expect(q("browser-profile")[0]!.textContent).toBe("Work");
  expect(q("browser-profile-w")[0]!.getAttribute("aria-pressed")).toBe("true");
  act(() => q("browser-profile-agent")[0]!.click());
  expect(onPick).toHaveBeenCalledWith("agent");
  act(() => q("browser-profile-clear")[0]!.click());
  expect(onClear).not.toHaveBeenCalled();
  expect(q("browser-profile-row")[0]!.textContent).toContain("Clear Work's cookies and site data?");
  act(() => q("browser-profile-clear-confirm")[0]!.click());
  expect(onClear).toHaveBeenCalledTimes(1);
  // An agent's page shows its profile, fixed; where the system has no named stores, Default only, and it says why.
  draw({ profile: { ...profile, current: "agent", open: true, locked: true } });
  expect(q("browser-profile-default")[0]!.hasAttribute("disabled")).toBe(true);
  expect(host.textContent).toContain("An agent's page stays on Agent.");
  draw({ profile: { ...profile, open: true, named: false, options: [options[0]!], canClear: false } });
  expect(host.textContent).toContain("Profiles need macOS 14 or later.");
  expect(q("browser-profile-clear")).toHaveLength(0);
});

it("the page's own zoom shows when it is not 100% and resets", () => {
  const onReset = vi.fn();
  draw({ zoom: { level: 1.25, onReset } });
  expect(q("browser-zoom")[0]!.textContent).toBe("125%");
  act(() => q("browser-zoom")[0]!.click());
  expect(onReset).toHaveBeenCalledOnce();
});

it("the shelf cancels a download going, shows a finished one in Finder, and clears the ended ones", () => {
  const shelf = { onCancel: vi.fn(), onReveal: vi.fn(), onClear: vi.fn() };
  draw({ downloads: { items: [download(1, "active")], ...shelf } });
  expect(q("browser-download")[0]!.textContent).toContain("25%");
  expect(q("browser-downloads-clear")).toHaveLength(0);
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="Cancel file-1.zip"]')!.click());
  expect(shelf.onCancel).toHaveBeenCalledWith(1);
  draw({ downloads: { items: [download(2, "done", { received: 200 }), download(1, "failed", { reason: "Network lost" })], ...shelf } });
  expect(q("browser-download").map((chip) => chip.textContent)).toEqual(["file-2.zip200 B", "file-1.zipNetwork lost"]);
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="Show file-2.zip in Finder"]')!.click());
  expect(shelf.onReveal).toHaveBeenCalledWith(2);
  act(() => q("browser-downloads-clear")[0]!.click());
  expect(shelf.onClear).toHaveBeenCalledOnce();
});

it("the shelf always shows a name's real end and marks a finished file the system will not check", () => {
  const shelf = { onCancel: () => {}, onReveal: () => {}, onClear: () => {} };
  const items = [
    download(1, "done", { name: `Invoice.pdf${" ".repeat(60)}.command`, quarantined: false }),
    download(2, "done", { name: "Invoice\u202Efdp.command" }),
    download(3, "active", { quarantined: false }),
  ];
  draw({ downloads: { items, ...shelf } });
  const ends = q("browser-download-end").map((end) => end.textContent);
  expect(ends).toEqual([".command", ".command", ".zip"]);
  expect(q("browser-download")[1]!.textContent).not.toContain("\u202E");
  expect(q("browser-download-unchecked").map((mark) => mark.closest("[data-testid=browser-download]")!.textContent)).toEqual([
    "Invoice.pdf .command50 BNot quarantined",
  ]);
  // Every item keeps its own width (the row scrolls): only a name's start is ever cut.
  expect(q("browser-download").every((chip) => chip.className.includes("shrink-0"))).toBe(true);
});

it("a name's whole extension shows, up to 16 characters, and nothing invisible takes its place", () => {
  const shelf = { onCancel: () => {}, onReveal: () => {}, onClear: () => {} };
  const items = [
    download(1, "done", { name: `notes.${"x".repeat(13)}cmd` }),
    download(2, "done", { name: `a.${"y".repeat(30)}` }),
    download(3, "done", { name: "report\u034F\u200B\u3164 \u0301.pdf\u2066" }),
    download(4, "done", { name: "re\u0301sume\u0301.pdf" }),
    download(5, "done", { name: ".profile" }),
  ];
  draw({ downloads: { items, ...shelf } });
  const ends = q("browser-download-end").map((end) => end.textContent);
  expect(ends).toEqual([`.${"x".repeat(13)}cmd`, "y".repeat(16), ".pdf", ".pdf", ""]);
  const names = q("browser-download").map((chip) => chip.querySelector("[title]")!.getAttribute("title"));
  expect(names[2]).toBe("report .pdf");
  expect(names[3]).toBe("re\u0301sume\u0301.pdf");
});
