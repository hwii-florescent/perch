import { describe, expect, it } from "vitest";
import { MAX_DIAGRAMS, closedDiagrams, fenceDisplayMath, isDiagramLang } from "./displayMath";

describe("fenceDisplayMath", () => {
  it("rewrites a display block, multi-line or on one line, as a math fence", () => {
    expect(fenceDisplayMath("Before:\n$$\nE = mc^2\n$$\nAfter.")).toBe("Before:\n```math\nE = mc^2\n```\nAfter.");
    expect(fenceDisplayMath("$$\\frac{a}{b}$$")).toBe("```math\n\\frac{a}{b}\n```");
    // A dollar sign inside the formula is the formula's.
    expect(fenceDisplayMath("$$\\text{cost} = \\$5$$")).toBe("```math\n\\text{cost} = \\$5\n```");
    // The formula may start on the opening line and end on the closing one.
    expect(fenceDisplayMath("$$ a +\nb $$")).toBe("```math\n a +\nb \n```");
    expect(fenceDisplayMath("$$\na \\\\\nb\n$$\n\n$$c$$")).toBe("```math\na \\\\\nb\n```\n\n```math\nc\n```");
  });

  it("leaves text that is not a closed display block at the first column as it is", () => {
    for (const text of [
      "No math here.",
      "Inline $$x$$ in a sentence.", // not at the first column
      "  $$\n  x\n  $$", // indented
      "- $$x$$", // in a list
      "> $$x$$", // in a quote
      "$$\nnever closed", // open: stays text, even while streaming
      "$$\nx\n\ny\n$$", // a blank line ends it first
      "$$x$$ and more", // prose after it
      "$$x$$ $$y$$", // two on one line
      "$$$$", // empty
      "$$ $$",
      "```\n$$x$$\n```", // in a fence
      "~~~~md\n```\n$$x$$\n```\n~~~~",
    ]) {
      expect(fenceDisplayMath(text), text).toBe(text);
    }
  });

  it("reads a message of unclosed openers in one pass", () => {
    // Each opener looked ahead to the next closing line on its own, so 20,000 of them took seconds.
    const openers = Array.from({ length: 20_000 }, (_, i) => `$$ a_{${i}}`).join("\n");
    const started = performance.now();
    expect(fenceDisplayMath(openers)).toBe(openers);
    expect(fenceDisplayMath(`${openers}\nb $$`)).toBe(`\`\`\`math\n a_{0}\n${openers.split("\n").slice(1).join("\n")}\nb \n\`\`\``);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("picks a fence no line of the formula can close", () => {
    expect(fenceDisplayMath("$$\n```\n$$")).toBe("````math\n```\n````");
  });

  it("knows the languages it draws, and which of a message's diagram fences closed", () => {
    expect(["mermaid", "math", "perch-ui", "js", ""].map(isDiagramLang)).toEqual([true, true, false, false, false]);
    expect(MAX_DIAGRAMS).toBe(20);
    // The closed diagram fences, de-indented as marked gives them; one left open is not among them.
    expect([...closedDiagrams("```mermaid\nflowchart LR\n```\n  ```math\n  x\n   y\n  ```\n```js\na\n```\n```mermaid\nopen")]).toEqual([
      "mermaid\nflowchart LR",
      "math\nx\n y",
    ]);
    expect([...closedDiagrams("````mermaid\n```\n~~~\n````")]).toEqual(["mermaid\n```\n~~~"]);
  });
});
