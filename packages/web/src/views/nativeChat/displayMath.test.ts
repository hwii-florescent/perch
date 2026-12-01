import { describe, expect, it } from "vitest";
import { MAX_DIAGRAMS, endsInOpenFence, fenceDisplayMath, isDiagramLang } from "./displayMath";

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

  it("picks a fence no line of the formula can close", () => {
    expect(fenceDisplayMath("$$\n```\n$$")).toBe("````math\n```\n````");
  });

  it("knows the languages it draws, and a message's last fence that is still open", () => {
    expect(["mermaid", "math", "perch-ui", "js", ""].map(isDiagramLang)).toEqual([true, true, false, false, false]);
    expect(MAX_DIAGRAMS).toBe(20);
    expect(endsInOpenFence("```mermaid\nflowchart LR")).toBe(true);
    expect(endsInOpenFence("```mermaid\nflowchart LR\n```")).toBe(false);
    expect(endsInOpenFence("````\n```\n")).toBe(true);
    expect(endsInOpenFence("text")).toBe(false);
  });
});
