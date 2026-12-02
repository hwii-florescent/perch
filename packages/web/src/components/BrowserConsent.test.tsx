// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AgentConsentRequestMessage } from "@perch/shared";
import { BrowserConsent } from "./BrowserConsent";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement, terminal: HTMLTextAreaElement;
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const card = (requestId: string, expiresAt = 2_000): AgentConsentRequestMessage => ({
  type: "agent.consent.request", requestId, sessionId: "s1", agent: "Claude", workspaceId: "w",
  target: { kind: "local_pages" }, class: "observe", title: "Let Claude use browser pages in main?",
  detail: "Claude wants to read a local page.", allowLabel: "Allow local pages", expiresAt,
});

beforeEach(() => {
  terminal = document.createElement("textarea"); document.body.append(terminal); terminal.focus();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); terminal.remove(); });

it("shows the oldest waiting card as an alert with labelled buttons, and never takes the keyboard", async () => {
  const onAnswer = vi.fn();
  await act(async () => root.render(<BrowserConsent cards={[card("c1"), card("c2")]} now={1_000} onAnswer={onAnswer} />));
  const shown = q("consent-card")!;
  expect(shown.getAttribute("role")).toBe("alert");
  expect(shown.getAttribute("aria-label")).toBe("Let Claude use browser pages in main?");
  expect(shown.textContent).toContain("1 more waiting");
  expect(q("consent-allow")!.textContent).toBe("Allow local pages");
  expect(q("consent-not-now")!.textContent).toBe("Not now");
  expect(document.querySelector("[autofocus]")).toBeNull();
  expect(document.activeElement).toBe(terminal);
  act(() => q("consent-allow")!.click());
  expect(onAnswer).toHaveBeenCalledWith("c1", "allow");
  act(() => q("consent-not-now")!.click());
  expect(onAnswer).toHaveBeenLastCalledWith("c1", "not_now");
  expect(document.activeElement).toBe(terminal);
});

it("draws nothing when no card waits or every card has expired", async () => {
  await act(async () => root.render(<BrowserConsent cards={[]} now={1_000} onAnswer={() => {}} />));
  expect(q("consent-card")).toBeNull();
  await act(async () => root.render(<BrowserConsent cards={[card("c1", 900)]} now={1_000} onAnswer={() => {}} />));
  expect(q("consent-card")).toBeNull();
});
