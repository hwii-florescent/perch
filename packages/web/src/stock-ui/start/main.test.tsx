// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import Start from "./main";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// A keycap is one unbreakable word in a row that may be narrow: if it can shrink, "Space" wraps onto two lines and
// the second overlaps the next row (a flex item shrinks to its box; only `whitespace-nowrap` keeps the word whole).
it("keeps every shortcut keycap on one line and out of the row's shrinking", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const noop = () => {};
  const props = { kind: "home", hostId: "local", logo: "", projectCwds: [], actions: { addProject: noop, startIn: noop } };
  act(() => root.render(<Start {...(props as unknown as Parameters<typeof Start>[0])} />));
  const caps = Array.from(host.querySelectorAll("kbd"));
  expect(caps.map((cap) => cap.textContent)).toContain("Space");
  for (const cap of caps) {
    expect(cap.className, cap.textContent ?? "").toMatch(/\bwhitespace-nowrap\b/);
    expect(cap.className, cap.textContent ?? "").toMatch(/\bshrink-0\b/);
  }
  act(() => root.unmount());
  host.remove();
});
