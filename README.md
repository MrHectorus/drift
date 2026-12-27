<p align="center">
  <img src="assets/scout.png" width="196" alt="Scout, a pixel ghost checking a folded map">
</p>

<h1 align="center">Drift</h1>

<p align="center"><em>You moved the code. Did you update the map?</em></p>

<p align="center">
  <a href="https://github.com/MrHectorus/drift/actions/workflows/ci.yml"><img src="https://github.com/MrHectorus/drift/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/MrHectorus/drift/releases"><img src="https://img.shields.io/github/v/release/MrHectorus/drift?style=flat-square&color=187d75" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/node-22%2B-172339?style=flat-square" alt="Node 22 or newer">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-172339?style=flat-square" alt="MIT license"></a>
</p>

Drift checks the instructions you give coding agents against the files and `package.json` in your checkout. If you rename `dev` to `start` and forget about `CLAUDE.md`, Drift points to the exact line that still says `npm run dev`.

<p align="center">
  <img src="assets/demo.gif" width="760" alt="Drift finds three issues in CLAUDE.md: Node 18 conflicts with the minimum of 22, src/server.ts is missing, and the dev script is gone.">
</p>

<p align="center"><a href="#try-it">Try it</a> · <a href="#what-it-checks">Checks</a> · <a href="#github-actions">GitHub Actions</a> · <a href="#contributing">Contributing</a></p>

## Try it

From the root of a project with an agent guide, run this with Node.js 22+ and npm:

```sh
npx --yes github:MrHectorus/drift#v0.1.0
```

This fetches the tagged version from GitHub. The scan itself works offline, has **zero runtime dependencies** and never runs the commands it reads.

To keep it in a project:

```sh
npm install -D github:MrHectorus/drift#v0.1.0
npx driftcheck
npx driftcheck ./packages/web --json
```

Drift reads `AGENTS.md`, `CLAUDE.md`, `.cursorrules` and `.github/copilot-instructions.md` in the selected directory. For a monorepo, point it at one package at a time.

## What it checks

| Guide says | Drift checks |
| :--- | :--- |
| `src/auth.ts`, `/backend/`, `[setup](docs/start.md)` | Does that file or directory exist? |
| `npm run dev`, `pnpm run test:ci` | Is the script in `package.json`? Also supports explicit `yarn run` and `bun run`. |
| `npm ls react`, `npm list @team/ui` | Is the package declared in dependencies, dev, peer or optional dependencies? |
| Use Node 18 | Does the major version fit a simple `engines.node` constraint such as `>=22` or `^20.0.0`? |

Use backticks around paths and commands. Drift also reads local Markdown links and commands at the start of lines in shell or unlabelled code fences. Inline paths start at the project root, even with a leading `/`. Relative links start beside the guide.

**Limits.** Drift checks literal references, not intent. It skips symlinks, parent traversals, URLs, globs and paths with spaces. It doesn't parse shell pipelines, resolve workspace scripts or interpret complex semver ranges. It checks Node majors, not individual releases. Without a `package.json`, only path checks run.

For a generated file or an intentional counterexample, skip that line:

```md
The build writes `generated/client.ts`. <!-- drift-ignore -->
```

In a shell block, end the command with `# drift-ignore` instead.

## GitHub Actions

After installing Drift as a dev dependency and committing your npm lockfile, add these steps to a job that has checked out the repo and set up Node 22+:

```yaml
- run: npm ci --ignore-scripts
- run: npx --no-install driftcheck
```

Exit codes: **0** no issues, **1** drift found, **2** input error (including no guide). With `--json`, stdout contains `files`, `checks` and `issues`. Check the count: zero checks means Drift found no supported references. Input errors go to stderr.

## Contributing

```sh
git clone https://github.com/MrHectorus/drift.git
cd drift
npm ci --ignore-scripts
npm test
node dist/cli.js
node dist/cli.js examples/stale
```

The last command intentionally exits **1**. Try correcting the [example guide](examples/stale/CLAUDE.md) to use Node 22, `server.js` and `npm run start`, then rerun it.

Found a false positive? [Open an issue](https://github.com/MrHectorus/drift/issues/new) with a minimal guide, the relevant file layout and what you expected. Leave private paths and credentials out. For changes, see [AGENTS.md](AGENTS.md).

[MIT](LICENSE) · MrHectorus
