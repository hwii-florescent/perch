// Spike only: bundles each DOM-free renderer as one script that sets globalThis.spikeRender(source) -> SVG,
// the shape the QuickJS bench (../qjs) and the Node bench (bench-node.mjs) load.
import { build } from "esbuild";
import { mkdirSync } from "node:fs";

const entries = {
  pele: `import { render } from "pele"; globalThis.spikeRender = (src) => render(src).svg;`,
  "beautiful-mermaid": `import { renderMermaidSVG } from "beautiful-mermaid"; globalThis.spikeRender = (src) => renderMermaidSVG(src);`,
  // MathJax 3 TeX to SVG on its own light DOM; no browser DOM. \\href and the html package are left
  // out, and 'safe' filters what remains, as a chat would configure it.
  mathjax: `
    import { mathjax } from "mathjax-full/js/mathjax.js";
    import { TeX } from "mathjax-full/js/input/tex.js";
    import { SVG } from "mathjax-full/js/output/svg.js";
    import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
    import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
    import "mathjax-full/js/input/tex/ams/AmsConfiguration.js";
    import "mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js";
    import "mathjax-full/js/input/tex/noundefined/NoUndefinedConfiguration.js";
    import "mathjax-full/js/ui/safe/SafeHandler.js";
    const adaptor = liteAdaptor();
    RegisterHTMLHandler(adaptor);
    const svg = new SVG({ fontCache: "local" });
    // A new TeX input for every block, so a \\def or \\newcommand in one reply cannot change how a
    // later block draws.
    globalThis.spikeRender = (src) => {
      const tex = new TeX({ packages: ["base", "ams", "newcommand", "noundefined"], maxMacros: 1000, maxBuffer: 5120 });
      const doc = mathjax.document("", { InputJax: tex, OutputJax: svg });
      return adaptor.innerHTML(doc.convert(src, { display: true }));
    };
  `,
};

mkdirSync("bundles", { recursive: true });
for (const [name, contents] of Object.entries(entries)) {
  await build({
    stdin: { contents, resolveDir: process.cwd(), loader: "js" },
    bundle: true,
    format: "iife",
    platform: "neutral",
    mainFields: ["module", "main"],
    target: "es2020",
    minify: true,
    outfile: `bundles/${name}.js`,
    logLevel: "warning",
  });
}
