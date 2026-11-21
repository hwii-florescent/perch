// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("cards.tsx is the chat's SuggestionCards.tsx unchanged (a screen may import only its own files)", () => {
  expect(readFileSync("src/stock-ui/terminal-suggestions/cards.tsx", "utf8")).toBe(readFileSync("src/stock-ui/chat/SuggestionCards.tsx", "utf8"));
});
