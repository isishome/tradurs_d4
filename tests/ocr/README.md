# OCR regression tests

Run `npm run test:ocr` from `d4` with dependencies installed and the sibling
`../query/d4` dictionary available. The command builds the current matcher and
runs the suite offline. It requires no browser, development server or model download.

The [deployment workflow](../../.github/workflows/deploy.yml) runs `npm test`.
Its OCR step covers only `client.test.mjs` and `dev-deps.test.mjs`. Run the full
suite locally to check listing rendering and text matching before a release.
These checks do not run on the production server.

Coverage includes worker lifecycle/errors, Vite dependency optimization, affix values
and ranges, property/affix boundaries, quality/transmutation metadata, and legendary
effects. Four text fixtures retain actual user-image OCR output for parser regression.
They do not measure engine accuracy. Generated test bundles/caches are ignored.

The listing regressions use the same Korean and English catalog to render
`D4Affix.vue` with Vue SSR. They cover legacy Wendigo rolls, fixed set counts
and separate aspect values. The matcher examples from listings 265739 and 265598
use transcribed public card text. No live API or game screenshots are required.

The Tesseract/Paddle comparison harness, screenshots and benchmark artifacts were
removed at the user's request on 2026-09-27. Historical results remain in Git history
and `query/d4/docs/tasks/task-csj-008.md`.
