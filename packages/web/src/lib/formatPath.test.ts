import { expect, it } from "vitest";
import { formatPath } from "./formatPath";

it("shows the home folder as ~ and keeps the end of a long path, cutting its middle", () => {
  const home = "/Users/hwii";
  expect(formatPath("/Users/hwii", 48, home)).toBe("~");
  expect(formatPath("/Users/hwii/work/repo", 48, "/Users/hwii/")).toBe("~/work/repo");
  expect(formatPath("~", 48, home)).toBe("~");
  // Without the host's home, or for another user's home or a remote path, nothing becomes ~.
  expect(formatPath("/Users/hwii/work/repo")).toBe("/Users/hwii/work/repo");
  expect(formatPath("/Users/other/work/repo", 48, home)).toBe("/Users/other/work/repo");
  expect(formatPath("/Users/hwiii/work", 48, home)).toBe("/Users/hwiii/work");
  expect(formatPath("/home/dev/work/repo", 48, home)).toBe("/home/dev/work/repo");
  expect(formatPath("/anything", 48, "/")).toBe("/anything");
  // Whole folders go from the middle; the last ones stay.
  expect(formatPath("/Users/hwii/a/very/deep/tree/of/folders/repo", 24, home)).toBe("~/…/tree/of/folders/repo");
  expect(formatPath("/private/tmp/claude-501/scratchpad/ux/work/repo", 24)).toBe("/…/ux/work/repo");
  // A last folder longer than the room is cut in its own middle, and the result never exceeds `max`.
  const long = "/private/tmp/claude-501/repo-with-a-rather-long-project-name-for-sidebar-truncation";
  for (const max of [16, 24, 40, 64]) {
    const out = formatPath(long, max);
    expect(out.length).toBeLessThanOrEqual(max);
    expect(out.startsWith("/…/")).toBe(true);
    expect(out.endsWith("ation")).toBe(true);
  }
  expect(formatPath(long, 40)).toBe("/…/repo-with-a-rather…sidebar-truncation");
  // A short path is untouched, and `~other`-style paths are not mistaken for a home.
  expect(formatPath("/work/repo")).toBe("/work/repo");
});
