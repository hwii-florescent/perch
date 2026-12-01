// Spike only: the same bundles and corpus as the QuickJS bench, in Node (V8 with its JIT), for scale.
// Usage: node bench-node.mjs ../corpus <out dir>
// A MathJax error picture (merror) is not counted as a success. Drawability is checked only by the
// QuickJS bench, which links usvg.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import vm from "node:vm";

const [corpus, out] = process.argv.slice(2);
const mermaid = readdirSync(corpus).filter((f) => f.endsWith(".mmd")).sort()
  .map((f) => [f.replace(/\.mmd$/, ""), readFileSync(`${corpus}/${f}`, "utf8")]);
const math = [
  ...JSON.parse(readFileSync(`${corpus}/math.json`, "utf8")).map((t, i) => [`math-${String(i + 1).padStart(2, "0")}`, t]),
  ...JSON.parse(readFileSync(`${corpus}/math-hostile.json`, "utf8")).map((t, i) => [`hostile-math-${String(i + 1).padStart(2, "0")}`, t]),
];
const median = (v) => v.sort((a, b) => a - b)[v.length >> 1];
const results = {};
for (const [name, inputs] of [["pele", mermaid], ["beautiful-mermaid", mermaid], ["mathjax", math]]) {
  const context = vm.createContext({ console: { log() {}, warn() {}, error() {} }, atob });
  context.globalThis = context;
  const started = performance.now();
  vm.runInContext(readFileSync(`bundles/${name}.js`, "utf8"), context);
  const loadMs = performance.now() - started;
  const dir = `${out}/node-${name}`;
  mkdirSync(dir, { recursive: true });
  const rows = [];
  let first = null;
  for (const [id, src] of inputs) {
    try {
      const t0 = performance.now();
      const svg = context.spikeRender(src);
      if (first === null) first = performance.now() - t0;
      const times = [];
      for (let i = 0; i < 10; i++) { const t = performance.now(); context.spikeRender(src); times.push(performance.now() - t); }
      writeFileSync(`${dir}/${id}.svg`, svg);
      const errorPicture = svg.includes('data-mml-node="merror"');
      rows.push({ id, ok: !errorPicture, error_picture: errorPicture, median_ms: median(times), svg_bytes: svg.length });
    } catch (e) {
      rows.push({ id, ok: false, error: String(e?.message ?? e).slice(0, 160) });
    }
  }
  results[name] = { load_ms: loadMs, first_call_ms: first, rows };
}
writeFileSync(`${out}/node-results.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
