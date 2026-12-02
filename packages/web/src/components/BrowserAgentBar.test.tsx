// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BrowserActivityMessage, ConsentGrant } from "@perch/shared";
import { BrowserAgentBar } from "./BrowserAgentBar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement, terminal: HTMLTextAreaElement;
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const grant: ConsentGrant = { sessionId: "s1", agent: "claude", workspaceId: "w", target: { kind: "local_pages" }, since: 1 };
const latest: BrowserActivityMessage = { type: "browser.activity", pageId: "p", sessionId: "s1", agent: "claude", verb: "click", summary: "clicked Send", at: 2 };
const draw = (props: Parameters<typeof BrowserAgentBar>[0]) => act(async () => root.render(<BrowserAgentBar {...props} />));

beforeEach(() => {
  terminal = document.createElement("textarea"); document.body.append(terminal); terminal.focus();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); terminal.remove(); });

it("says who may use the page and what it did last, and Stop ends that run's grants", async () => {
  const onStop = vi.fn();
  await draw({ grants: [grant], latest, onStop });
  const bar = q("agent-bar")!;
  expect(bar.getAttribute("role")).toBe("status");
  expect(bar.getAttribute("aria-label")).toBe("Claude may use this page: clicked Send");
  const stop = q("agent-bar-stop")!;
  expect(stop.getAttribute("aria-label")).toBe("Stop: end this agent's access to pages");
  expect(document.querySelector("[autofocus]")).toBeNull();
  expect(document.activeElement).toBe(terminal);
  act(() => stop.click());
  expect(onStop).toHaveBeenCalledWith(["s1"]);
});

it("Stop ends every agent that may use the page, whichever the bar names", async () => {
  const onStop = vi.fn();
  const codex: ConsentGrant = { ...grant, sessionId: "s2", agent: "codex", target: { kind: "origin", origin: "http://localhost:3000" } };
  await draw({ grants: [grant, codex], latest: { ...latest, sessionId: "s2", agent: "codex" }, onStop });
  expect(q("agent-bar")!.getAttribute("aria-label")).toBe("Codex may use this page: clicked Send");
  act(() => q("agent-bar-stop")!.click());
  expect(onStop).toHaveBeenCalledWith(["s1", "s2"]);
});

it("keeps the agent's earlier actions a press away", async () => {
  await draw({ grants: [grant], latest, earlier: ["filled Email", "read the page"], onStop: () => {} });
  const earlier = q("agent-bar-earlier") as HTMLDetailsElement;
  expect(earlier.open).toBe(false);
  expect(earlier.querySelector("summary")!.textContent).toBe("2 earlier");
  expect([...earlier.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["filled Email", "read the page"]);
  await draw({ grants: [grant], latest, onStop: () => {} });
  expect(q("agent-bar-earlier")).toBeNull();
});

it("names a page an agent opened, offers no Stop without a grant, and draws nothing for an untouched page", async () => {
  await draw({ opened: true, onStop: () => {} });
  expect(q("agent-bar")!.textContent).toBe("Opened by An agent, without your logins");
  await draw({ latest, onStop: () => {} });
  expect(q("agent-bar")!.textContent).toBe("Claude used this page: clicked Send");
  expect(q("agent-bar-stop")).toBeNull();
  await draw({ onStop: () => {} });
  expect(q("agent-bar")).toBeNull();
});
