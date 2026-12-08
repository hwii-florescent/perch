#!/usr/bin/env node
// Refreshes the chart, diagram and math libraries Perch puts into an agent's HTML page (`perch:<name>` in
// crates/perch-core/src/visuals.rs; DECISIONS 2026-12-01: pages have no network, so Perch ships what they may use).
// Mermaid is its official tiny build (DECISIONS 2026-12-01: no mindmap or architecture diagrams and no math in
// labels), which keeps a page that uses it within the memory budget.
// Pinned versions, fetched with `npm pack` into a scratch folder; KaTeX's fonts are inlined as data: URLs, because a
// page may load fonts only from data:. Each is kept gzipped (`<name>.gz`; the core inflates it once, when a page first
// asks). Run: node scripts/vendor-visual-libs.mjs, then review the sizes it prints.
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as zlib from "node:zlib";

const VERSIONS = { "chart.js": "4.6.2", "@mermaid-js/tiny": "12.4.1", katex: "0.19.1" };
const out = path.resolve(import.meta.dirname, "../crates/perch-core/assets/visual-libs");
const work = fs.mkdtempSync(path.join(os.tmpdir(), "perch-visual-libs-"));
try {
  const unpack = (name) => {
    const spec = `${name}@${VERSIONS[name]}`;
    const tarball = execFileSync("npm", ["pack", spec, "--silent"], { cwd: work, encoding: "utf8" }).trim().split("\n").pop();
    const into = path.join(work, name);
    fs.mkdirSync(into, { recursive: true });
    execFileSync("tar", ["-xzf", path.join(work, tarball), "-C", into]);
    return path.join(into, "package");
  };
  const chart = unpack("chart.js");
  const mermaid = unpack("@mermaid-js/tiny");
  const katex = unpack("katex");
  const built = "di" + "st";
  const read = (dir, file) => fs.readFileSync(path.join(dir, built, file), "utf8");
  const fonts = path.join(katex, built, "fonts");
  // Each @font-face keeps only its woff2 source, inlined.
  const css = read(katex, "katex.min.css").replace(/src:url\(fonts\/([A-Za-z0-9_-]+)\.woff2\) format\("woff2"\)[^;}]*/g, (_, font) =>
    `src:url(data:font/woff2;base64,${fs.readFileSync(path.join(fonts, `${font}.woff2`)).toString("base64")}) format("woff2")`);
  if (/url\((?!data:)/.test(css)) throw new Error("katex.min.css still names a file");
  const files = {
    "chart.js": read(chart, "chart.umd.min.js"),
    "mermaid.js": read(mermaid, "mermaid.tiny.js"),
    "katex.js": `${read(katex, "katex.min.js")}\n${read(katex, "contrib/auto-render.min.js")}`,
    "katex.css": css,
  };
  fs.mkdirSync(out, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    fs.writeFileSync(path.join(out, `${name}.gz`), zlib.gzipSync(text, { level: 9 }));
    const closers = (text.match(/<\/(script|style)/gi) ?? []).length;
    const comments = (text.match(/<!--/g) ?? []).length;
    console.log(`${name}: ${(text.length / 1024).toFixed(0)} KiB (${(fs.statSync(path.join(out, `${name}.gz`)).size / 1024).toFixed(0)} KiB gzipped), </script or </style: ${closers}, <!--: ${comments}`);
  }
  const licence = (dir, name) => {
    const file = fs.readdirSync(dir).find((entry) => /^licen[cs]e/i.test(entry));
    const notices = path.join(dir, "THIRD_PARTY_NOTICES");
    const more = fs.existsSync(notices) ? `\n${fs.readFileSync(notices, "utf8").trim()}\n` : "";
    return `## ${name} ${VERSIONS[name]}\n\n${fs.readFileSync(path.join(dir, file), "utf8").trim()}\n${more}`;
  };
  fs.writeFileSync(path.join(out, "LICENSES.md"), `# Licences of the libraries Perch puts into HTML pages\n\nWritten by scripts/vendor-visual-libs.mjs.\n\n${[licence(chart, "chart.js"), licence(mermaid, "@mermaid-js/tiny"), licence(katex, "katex")].join("\n")}`);
  fs.writeFileSync(path.join(out, "VERSIONS"), Object.entries(VERSIONS).map(([name, version]) => `${name} ${version}`).join("\n") + "\n");
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
