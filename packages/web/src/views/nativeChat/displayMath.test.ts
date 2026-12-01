import { describe, expect, it } from "vitest";
import { MAX_DIAGRAMS, fenceClosed, fenceDisplayMath, isDiagramLang } from "./displayMath";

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

  it("reads a long unclosed line in one pass", () => {
    const line = `$$${"a ".repeat(20_000)}`;
    const started = performance.now();
    expect(fenceDisplayMath(line)).toBe(line);
    expect(fenceDisplayMath(`${line}$$`)).toBe(`\`\`\`math\n${line.slice(2).trim()}\n\`\`\``);
    expect(performance.now() - started).toBeLessThan(100);
  });

  it("does not reach into a fenced example for a closing $$", () => {
    const text = "$$ a\n```tex\nx $$\n```";
    expect(fenceDisplayMath(text)).toBe(text);
    expect(fenceDisplayMath("$$ a\n```tex $$\nb $$")).toBe("$$ a\n```tex $$\nb $$");
  });

  it("rewrites a closed block of a hundred thousand lines without overflowing", () => {
    const tall = `$$\n${"a\n".repeat(130_000)}$$`;
    const fenced = fenceDisplayMath(tall);
    expect(fenced.startsWith("```math\na\n")).toBe(true);
    expect(fenced.endsWith("a\n```")).toBe(true);
  });

  it("knows a fence opened on a list item's line, which ends with its item", () => {
    expect(fenceDisplayMath("- ```js\n  x\n  ```\n\n$$y$$")).toBe("- ```js\n  x\n  ```\n\n```math\ny\n```");
    expect(fenceDisplayMath("10. ```js\n    x\n    ```\n\n$$y$$")).toBe("10. ```js\n    x\n    ```\n\n```math\ny\n```");
    // Left open, it ends where the item does: the formula after it is the message's.
    expect(fenceDisplayMath("- ```js\n  x\n$$y$$")).toBe("- ```js\n  x\n```math\ny\n```");
    // A fence inside it is still a fence.
    expect(fenceDisplayMath("- ```js\n  x\n  ```\n```\n$$y$$\n```")).toBe("- ```js\n  x\n  ```\n```\n$$y$$\n```");
  });

  it("picks a fence no line of the formula can close", () => {
    expect(fenceDisplayMath("$$\na ``` b\n$$")).toBe("````math\na ``` b\n````");
  });

  it("knows the languages it draws, and whether a code block's fence closed", () => {
    expect(["mermaid", "math", "perch-ui", "js", ""].map(isDiagramLang)).toEqual([true, true, false, false, false]);
    expect(MAX_DIAGRAMS).toBe(20);
    // A code block as marked read it is closed when its last line closes its fence; indented code has none.
    expect(fenceClosed("```mermaid\nflowchart LR\n```\n")).toBe(true);
    expect(fenceClosed("  ```math\n  x\n  ```")).toBe(true);
    expect(fenceClosed("````mermaid\n```\n~~~")).toBe(false);
    expect(fenceClosed("```mermaid\nflowchart LR")).toBe(false);
    expect(fenceClosed("```mermaid")).toBe(false);
    expect(fenceClosed("    indented code\n")).toBe(true);
  });
});
