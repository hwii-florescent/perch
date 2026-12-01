import { expect, it } from "vitest";
import { parseUi } from "./uiBlocks";

it("reads one block or an array, with defaults", () => {
  expect(parseUi('{"type":"callout","text":"hi"}')).toEqual([{ type: "callout", tone: "info", text: "hi" }]);
  const blocks = parseUi('[{"type":"table","columns":["a"],"rows":[[1],["x"]]},{"type":"steps","items":[{"text":"t","state":"bogus"}]}]');
  expect(blocks).toEqual([
    { type: "table", columns: ["a"], rows: [["1"], ["x"]] },
    { type: "steps", items: [{ text: "t", state: "todo" }] },
  ]);
});

it("refuses what it cannot draw, so the message shows the code", () => {
  expect(parseUi('{"type":"callout"')).toBeNull(); // still streaming
  expect(parseUi('{"type":"iframe","src":"x"}')).toBeNull();
  expect(parseUi('{"type":"table","columns":["a"],"rows":["x"]}')).toBeNull();
  expect(parseUi("[]")).toBeNull();
});

it("reads a bar's value without running anything in it: an object or array that throws when converted is 0", () => {
  const bars = (value: string) => parseUi(`{"type":"bars","items":[{"label":"a","value":${value}}]}`);
  for (const value of ['{"toString":1}', '{"valueOf":1,"toString":1}', '[{"toString":1}]', "{}", "null", "true", '"x"']) {
    expect(bars(value), value).toEqual([{ type: "bars", items: [{ label: "a", value: 0 }] }]);
  }
  expect(bars('"2.5"')?.[0]).toEqual({ type: "bars", items: [{ label: "a", value: 2.5 }] });
  expect(bars("1e400")?.[0]).toEqual({ type: "bars", items: [{ label: "a", value: 0 }] });
});
