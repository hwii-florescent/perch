// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AgentIcon } from "./AgentIcon";

it("a plain terminal's mark takes the text colour, so no theme draws it as a solid black tile", () => {
  const svg = renderToStaticMarkup(<AgentIcon provider="terminal" />);
  expect(svg).toContain('stroke="currentColor"');
  expect(svg).not.toMatch(/#0{3,6}|#f{3,6}|fill="#/i);
});
