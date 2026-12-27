import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
function project(t, files) {
  const dir = mkdtempSync(join(tmpdir(), 'drift-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
}
function run(dir, ...args) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8' });
}

test('identifies stale paths by file and line, including links and root paths', t => {
  const dir = project(t, {
    'AGENTS.md': 'Edit `src/main.ts` in `src/`.\r\nRead [setup](docs/start.md#build).',
    'CLAUDE.md': 'See `/backend` and `./old.ts`.',
    'src/main.ts': '',
  });
  const result = run(dir);
  assert.match(result.stdout, /AGENTS\.md:2 .*docs\/start.md/);
  assert.match(result.stdout, /CLAUDE\.md:1 .*\/backend/);
  assert.match(result.stdout, /CLAUDE\.md:1 .*\.\/old.ts/);
  assert.match(result.stdout, /3 issues.*5 checks/);
  assert.equal(result.status, 1);
});

test('reads package scripts in inline code and shell blocks without executing them', t => {
  const dir = project(t, {
    'package.json': JSON.stringify({ scripts: { build: 'exit 1', 'test:ci': 'false' } }),
    '.cursorrules': 'Run `npm run build` and `yarn run start`.\n```sh\n$ pnpm run test:ci\nbun run lint\n```\n```js\nnpm run ignored\n```',
    '.github/copilot-instructions.md': 'Read [guide](review.md).\nRun `npm run constructor`.',
    '.github/review.md': '',
  });
  const r = run(dir);
  assert.match(r.stdout, /\.cursorrules:1 .*Missing script: start/);
  assert.match(r.stdout, /\.cursorrules:4 .*Missing script: lint/);
  assert.match(r.stdout, /copilot-instructions.md:2 .*Missing script: constructor/);
  assert.match(r.stdout, /3 issues.*6 checks/);
});

test('compares explicit Node majors and npm ls references to the root manifest', t => {
  const dir = project(t, {
    'package.json': JSON.stringify({ engines: {node: '>=22.3.0'}, devDependencies: {'@team/tool': '1'} }),
    'CLAUDE.md': 'Use Node.js 18.\nNode 22 or Node 24.\nCheck `npm ls @team/tool` and `npm ls react`.',
  });
  const r = run(dir);
  assert.match(r.stdout, /CLAUDE.md:1 .*Node 18.*>=22.3.0/);
  assert.match(r.stdout, /CLAUDE.md:3 .*Undeclared dependency: react/);
  assert.match(r.stdout, /2 issues.*5 checks/);
});

test('emits JSON for a selected project, skipping examples and unsafe references', t => {
  const dir = project(t, {
    'pkg/CLAUDE.md': [
      'See `src/main.ts` and `missing/`.',
      'Skip `https://example.org`, `../outside`, `*.ts`, `@scope/pkg` and `foo/<id>`.',
      'Ignore `generated/` <!-- drift-ignore -->',
      '```ts', 'const s = `example/nope`;', '```',
    ].join('\n'),
    'pkg/src/main.ts': '',
  });
  const r = run(dir, '--json', 'pkg');
  assert.equal(r.status, 1);
  assert.deepEqual(JSON.parse(r.stdout), {
    files: ['CLAUDE.md'], checks: 2,
    issues: [{file: 'CLAUDE.md', line: 1, rule: 'path', message: 'Missing path: missing/'}],
  });
});

test('distinguishes usage and input failures from a clean run', t => {
  const dir = project(t, {});
  for (const args of [[], ['--wrong'], ['.', '.'], ['missing']]) {
    const r = run(dir, ...args);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^drift: /);
    assert.doesNotMatch(r.stderr, /\n    at /);
  }
  writeFileSync(join(dir, 'AGENTS.md'), 'Run `npm run build`.');
  writeFileSync(join(dir, 'package.json'), '{private-data');
  const r = run(dir);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Invalid package.json/);
  assert.doesNotMatch(r.stderr, /private-data/);
  assert.match(run(dir, '--help').stdout, /Usage: driftcheck/);
});

test('a zero-check scan explains that nothing matched', t => {
  const dir = project(t, { 'AGENTS.md': 'Use clear names.' });
  const r = run(dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /No supported references/);
});

test('does not follow a symlink inside a path', { skip: process.platform === 'win32' }, t => {
  const dir = project(t, { 'AGENTS.md': 'See `alias/absent.md` and `AGENTS.md`.' });
  symlinkSync(dir, join(dir, 'alias'));
  const r = run(dir, '--json');
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).checks, 1);
});

test('ignores opt-outs in shell blocks and skips complex engine ranges', t => {
  const dir = project(t, {
    'AGENTS.md': 'Node 16.\n```bash\nnpm run local # drift-ignore\n```\nCheck `npm run test`.',
    'package.json': '{"engines":{"node":"^22 || ^24"},"scripts":{"test":"false"}}',
  });
  const r = run(dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /0 issues · 1 check/);
});
