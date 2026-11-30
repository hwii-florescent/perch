// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { StorageItem, StorageScreenProps, StorageState } from "@perch/sdk";
import Storage, { size } from "./main";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const q = (id: string) => document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const click = (id: string) => act(() => q(id)!.click());
const item = (id: string, bytes: number, extra: Partial<StorageItem> = {}): StorageItem => ({
  id, category: "build", label: `${id}/target`, path: `/Users/me/Github/${id}/target`, bytes, modifiedMs: 0, parts: 1, ...extra,
});
const scanned = (items: StorageItem[], extra: Partial<StorageState> = {}): StorageState => ({
  scanning: false, cleaning: false, items, notScanned: [], freedBytes: 0, results: [], scannedAt: Date.now(), ...extra,
});
function draw(props: Partial<StorageScreenProps>) {
  const all: StorageScreenProps = { state: null, available: true, onClose: vi.fn(), scan: vi.fn(), cancel: vi.fn(), clean: vi.fn(), ...props };
  act(() => root.render(<Storage {...all} />));
  return all;
}

it("sizes read as Finder's", () => {
  expect(size(812)).toBe("812 bytes");
  expect(size(3_400_000_000)).toBe("3.4 GB");
  expect(size(81_000_000_000)).toBe("81.0 GB");
  expect(size(197_300_000_000)).toBe("197 GB");
});

it("scans only when asked, and offers Stop while a scan runs", () => {
  const props = draw({});
  expect(q("storage-summary")!.textContent).toContain("Not scanned yet.");
  click("storage-scan");
  expect(props.scan).toHaveBeenCalledTimes(1);
  draw({ ...props, state: { ...scanned([]), scanning: true, scannedAt: undefined, progress: { root: "/Users/me/Github", done: 3, total: 9 } } });
  expect(q("storage-summary")!.textContent).toContain("Scanning ~/Github…");
  click("storage-cancel");
  expect(props.cancel).toHaveBeenCalledTimes(1);
  draw({ ...props, available: false, state: null });
  expect((q("storage-scan") as HTMLButtonElement).disabled).toBe(true);
});

it("deletes only ticked, unlocked items, after a confirmation that lists their paths", () => {
  const items = [item("perch", 81_000_000_000), item("busy", 13_000_000_000, { lock: "cargo is building here" }), item("site", 500_000_000)];
  const props = draw({ state: scanned(items) });
  expect(q("storage-summary")!.textContent).toContain("94.5 GB found");
  expect(q("storage-row-perch")).toBeNull();
  click("storage-group-toggle-build");
  expect(q("storage-tick-busy")).toBeNull();
  expect(q("storage-lock-busy")!.textContent).toBe("cargo is building here");
  expect((q("storage-delete") as HTMLButtonElement).disabled).toBe(true);
  click("storage-group-tick-build");
  expect(q("storage-delete")!.textContent).toBe("Delete 2 items (81.5 GB)");
  click("storage-tick-site");
  expect(q("storage-delete")!.textContent).toBe("Delete 1 item (81.0 GB)");
  click("storage-delete");
  expect(q("confirm-dialog")!.textContent).toContain("cannot be restored");
  expect(q("storage-confirm-paths")!.textContent).toBe("~/Github/perch/target");
  expect(props.clean).not.toHaveBeenCalled();
  click("confirm-accept");
  expect(props.clean).toHaveBeenCalledWith(["perch"]);
});

it("a warned item stays tickable, and the question repeats its warning", () => {
  const warning = "1 running Perch session works in this project. Its agent may be using this folder.";
  const props = draw({ state: scanned([item("perch", 81_000_000_000, { warning }), item("site", 500_000_000)]) });
  click("storage-group-toggle-build");
  expect(q("storage-warning-perch")!.textContent).toBe(warning);
  expect(q("storage-warning-site")).toBeNull();
  click("storage-tick-perch");
  click("storage-delete");
  expect(q("storage-confirm-warning-perch")!.textContent).toBe(warning);
  click("confirm-accept");
  expect(props.clean).toHaveBeenCalledWith(["perch"]);
});

it("shows what a clean freed and why an item was not deleted; a removed item lets go of its tick", () => {
  const props = draw({ state: scanned([item("perch", 81_000_000_000), item("site", 500_000_000)]) });
  click("storage-group-toggle-build");
  click("storage-tick-perch");
  draw({ ...props, state: scanned([item("site", 500_000_000)], { freedBytes: 81_000_000_000, results: [{ id: "perch", ok: true }, { id: "gone", ok: false, error: "Not in the latest scan" }] }) });
  expect(q("storage-freed")!.textContent).toBe("81.0 GB freed");
  expect(document.body.textContent).toContain("Not in the latest scan");
  expect((q("storage-delete") as HTMLButtonElement).disabled).toBe(true);
  draw({ ...props, state: scanned([item("site", 500_000_000)], { results: [{ id: "site", ok: false, error: "It was replaced after the scan" }] }) });
  expect(q("storage-row-site")!.textContent).toContain("It was replaced after the scan");
});

it("long categories draw in pages", () => {
  const items = Array.from({ length: 120 }, (_, i) => item(`p${i}`, 1000 + i));
  draw({ state: scanned(items) });
  click("storage-group-toggle-build");
  expect(document.querySelectorAll('[data-testid^="storage-row-"]').length).toBe(50);
  click("storage-more-build");
  expect(document.querySelectorAll('[data-testid^="storage-row-"]').length).toBe(100);
  expect(q("storage-more-build")!.textContent).toBe("Show 20 more");
});

it("says what was not scanned and links to Full Disk Access", () => {
  const openPermissions = vi.fn();
  draw({ state: scanned([], { notScanned: [{ path: "/Users/me/Documents", reason: "Needs Full Disk Access" }] }), openPermissions });
  expect(q("storage-not-scanned")!.textContent).toContain("Not scanned: ~/Documents (Needs Full Disk Access)");
  expect(q("storage-empty")!.textContent).toBe("Nothing to clean up.");
  click("storage-permissions");
  expect(openPermissions).toHaveBeenCalledTimes(1);
});
