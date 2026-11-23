// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { recentFiles, recordRecentFile } from "./recentFiles";
import { useFileTabs } from "./fileTabs";

class FakeStorage {
  private store = new Map<string, string>();
  getItem = (key: string) => this.store.get(key) ?? null;
  setItem = (key: string, value: string) => void this.store.set(key, value);
  removeItem = (key: string) => void this.store.delete(key);
}

beforeEach(() => { vi.stubGlobal("localStorage", new FakeStorage()); useFileTabs.setState({ tabs: [], active: null }); });

it("keeps each workspace's most recent opens first, once each, at most fifty", () => {
  recordRecentFile("w", "a.ts"); recordRecentFile("w", "b.ts"); recordRecentFile("w", "a.ts"); recordRecentFile("other", "z.ts");
  expect(recentFiles("w")).toEqual(["a.ts", "b.ts"]);
  expect(recentFiles("other")).toEqual(["z.ts"]);
  for (let index = 0; index < 60; index++) recordRecentFile("w", `f${index}.ts`);
  expect(recentFiles("w")).toHaveLength(50);
  expect(recentFiles("w")[0]).toBe("f59.ts");
  recordRecentFile("w", "");
  expect(recentFiles("w")[0]).toBe("f59.ts");
});

it("records files the tab strip opens, not reviews, browser pages or scoped files", () => {
  const tabs = useFileTabs.getState();
  tabs.open("w", "src/a.ts");
  tabs.openPreview("w", "src/b.ts");
  tabs.open("w", "", "review");
  tabs.open("w", "https://example.com", "browser");
  tabs.open("w", "c.ts", undefined, "scope");
  expect(recentFiles("w")).toEqual(["src/b.ts", "src/a.ts"]);
});
