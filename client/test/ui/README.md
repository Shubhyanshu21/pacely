# Browser-level tests (optional)

These render the real `Ask.jsx` in a simulated browser and exercise the real `api.js` with a fake `fetch`.
They need a few dev dependencies:

    npm i -D esbuild jsdom @testing-library/react@14 @testing-library/dom
    node client/test/ui/build.mjs
    node --test client/test/ui/ui.test.cjs client/test/ui/api.test.cjs

(`ui.test.cjs` expects React 18, which is what Vite templates use.)
