// Bundles the real Ask.jsx (with a mock API) and the real api.js so the tests in this folder can run in Node + jsdom.
import { build } from "esbuild";
import path from "node:path";
const here = import.meta.dirname;
const alias = { name: "alias", setup(b) {
  b.onResolve({ filter: /^\.\.\/api$/ }, () => ({ path: path.join(here, "mockApi.js") }));
  b.onResolve({ filter: /^\.\.\/util$/ }, () => ({ path: path.join(here, "util.js") }));
} };
await build({ entryPoints: [path.join(here, "entry.js")], bundle: true, platform: "node", format: "cjs", outfile: path.join(here, ".build/bundle.cjs"), jsx: "automatic", loader: { ".js": "jsx" }, plugins: [alias], external: ["react", "react-dom", "react/jsx-runtime"], logLevel: "error" });
await build({ entryPoints: [path.join(here, "../../src/api.js")], bundle: true, platform: "node", format: "cjs", outfile: path.join(here, ".build/api.bundle.cjs"), define: { "import.meta.env.VITE_API_URL": "undefined" }, logLevel: "error" });
console.log("bundles built");
