// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { GeneralSettingsProps } from "@perch/sdk";
import GeneralSettings from "./main";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const props = (extra: Partial<GeneralSettingsProps["actions"]>, isMobile = false): GeneralSettingsProps => ({
  settings: null, isMobile, agentChoices: [], searchEngines: [], paneLabels: false, sendWhileWorking: "steer",
  actions: { updateSettings: vi.fn(), setPaneLabels: vi.fn(), setSendWhileWorking: vi.fn(), clearBrowsingHistory: vi.fn(), ...extra },
});
const row = () => host.querySelector<HTMLButtonElement>('[data-testid="settings-open-storage"]');

it("offers Storage where Perch can open it, and not on a phone", () => {
  const openStorage = vi.fn();
  act(() => root.render(<GeneralSettings {...props({ openStorage })} />));
  expect(host.textContent).toContain("Find build output and caches you can delete.");
  act(() => row()!.click());
  expect(openStorage).toHaveBeenCalledTimes(1);
  act(() => root.render(<GeneralSettings {...props({ openStorage }, true)} />));
  expect(row()).toBeNull();
  act(() => root.render(<GeneralSettings {...props({})} />));
  expect(row()).toBeNull();
});

it("says web links open in Perch until the system browser is picked", () => {
  act(() => root.render(<GeneralSettings {...props({})} settings={{}} />));
  const links = () => host.querySelector<HTMLElement>('[data-testid="settings-browser-links"]')!;
  expect(host.textContent).toContain("Open web links in");
  expect(links().textContent).toContain("Perch");
  expect(links().textContent).not.toContain("System browser");
  act(() => root.render(<GeneralSettings {...props({})} settings={{ browserLinks: "system" }} />));
  expect(links().textContent).toContain("System browser");
});

it("lists the Projects whose agents may use local pages, and ends one", () => {
  const endLocalAccess = vi.fn();
  const end = () => host.querySelector<HTMLButtonElement>('[data-testid="settings-browser-local-access-end"]');
  act(() => root.render(<GeneralSettings {...props({ endLocalAccess })} />));
  expect(end()).toBeNull();
  act(() => root.render(<GeneralSettings {...props({ endLocalAccess })} localAccess={[{ id: "p1", name: "Shop" }]} />));
  expect(host.textContent).toContain("Local pages in Shop");
  act(() => end()!.click());
  expect(endLocalAccess).toHaveBeenCalledWith("p1");
});

it("lists browser profiles only from a core that keeps them, adds one by a free name and removes one after asking", () => {
  const updateSettings = vi.fn();
  const q = (id: string) => [...host.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  act(() => root.render(<GeneralSettings {...props({ updateSettings })} settings={{}} />));
  expect(q("settings-browser-profiles")).toHaveLength(0);
  const work = { id: "0123456789abcdef0123456789abcdef", name: "Work" };
  act(() => root.render(<GeneralSettings {...props({ updateSettings })} settings={{ browserProfiles: [work] }} />));
  expect(q("settings-browser-profile").map((row) => row.textContent)).toEqual(["WorkRemove"]);
  const input = q("settings-browser-profile-name")[0] as HTMLInputElement;
  const type = (text: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  for (const taken of ["agent", " work ", "Default"]) {
    type(taken);
    expect((q("settings-browser-profile-add")[0] as HTMLButtonElement).disabled, taken).toBe(true);
    expect(host.textContent).toContain("That name is taken.");
  }
  type(" Personal ");
  act(() => q("settings-browser-profile-add")[0]!.click());
  expect(updateSettings).toHaveBeenLastCalledWith({ browserProfiles: [work, { id: "", name: "Personal" }] });
  updateSettings.mockClear();
  act(() => q("settings-browser-profile-remove")[0]!.click());
  expect(updateSettings).not.toHaveBeenCalled();
  expect(host.textContent).toContain("Remove Work and its data?");
  act(() => q("settings-browser-profile-remove-confirm")[0]!.click());
  expect(updateSettings).toHaveBeenLastCalledWith({ browserProfiles: [] });
});

it("offers Safari's Web Inspector off by default, and turns it on only when the person flips it", () => {
  const updateSettings = vi.fn();
  act(() => root.render(<GeneralSettings {...props({ updateSettings })} settings={{}} />));
  const inspector = host.querySelector<HTMLElement>('[data-testid="settings-browser-web-inspector"]')!;
  expect(host.textContent).toContain("Needs macOS 13.3 or later.");
  expect((inspector as HTMLInputElement).checked).toBe(false);
  act(() => inspector.click());
  expect(updateSettings).toHaveBeenCalledWith({ browserWebInspector: true });
});
