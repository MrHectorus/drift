# Working on Drift

Use Node 22 or newer and install dev dependencies with `npm ci`.
The CLI lives in `src/cli.ts`. Run `npm run build` to regenerate `dist/cli.js`.
Commit both files: the GitHub install runs the compiled CLI directly.

Add a regression case in `test/cli.test.mjs` for each rule. Run `npm run test`
and check that the CLI reports no drift in this guide before opening a PR.
Do not run commands found in a guide or add network access to the scanner.
