# Gramlot Studio

Studio contains the Theme Designer and Component Designer. Page Designer is
planned. The standalone Theme Designer runs at https://theme.gramlot.org/.

## Development

Studio reads Gramlot source modules, widget documentation, grammars and built
runtime assets. Place a built Gramlot checkout with the Ant and application
style changes at `core/` (ignored by Git). The local migration already
provides this checkout. Keep its unpublished changes intact. A checkout
without `js/src/ant-palette.js` cannot build this version of Studio.

Use Node with unflagged node:sqlite (tested with Node 23.11), npm and a
Python environment with Gramlot's Python dependencies. Set PYTHON to that
interpreter. For a fresh compatible checkout, install the core dependencies
and build its runtime first. Run these commands from the Studio root.

~~~sh
npm --prefix core/js install
npm --prefix core/js run build
npm install --no-package-lock
npx playwright install chromium webkit
npm test
npm run build
npm run build:theme
npm run test:page
npm run test:theme
npm run test:standalone
~~~

Serve `build/gramlot-studio/` only in a trusted environment. Its component
inspector includes source code. The separate `build/gramlot-theme/` output
is for the standalone site. Serve each at its own HTTPS origin root.
Building does not deploy. Browser drafts belong to their origin.

See [HANDOFF.md](HANDOFF.md) for the transfer record and open work.
