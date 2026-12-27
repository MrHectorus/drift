#!/usr/bin/env node
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
const guides = ['AGENTS.md', 'CLAUDE.md', '.cursorrules', '.github/copilot-instructions.md'];
// Treat a leading slash as the project root. Never follow links out of a checkout.
function inspect(root, name) {
    const parts = name.split('/').filter(p => p && p !== '.');
    if (parts.includes('..') || /[:\\\x00-\x1f]/.test(name))
        return 'skip';
    let path = root;
    for (const [i, part] of parts.entries()) {
        path = join(path, part);
        const entry = lstatSync(path, { throwIfNoEntry: false });
        if (!entry)
            return 'missing';
        if (entry.isSymbolicLink())
            return 'skip';
        if (!entry.isDirectory()) {
            if (i !== parts.length - 1 || name.endsWith('/'))
                return 'missing';
            return entry.isFile() ? 'file' : 'skip';
        }
    }
    return 'directory';
}
function manifest(root) {
    if (inspect(root, 'package.json') !== 'file')
        return;
    const data = readFileSync(join(root, 'package.json'), 'utf8');
    try {
        const pkg = JSON.parse(data);
        if (pkg && typeof pkg === 'object' && !Array.isArray(pkg))
            return pkg;
    }
    catch { /* Report the file, never its contents. */ }
    throw new Error('Invalid package.json');
}
function names(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value) : [];
}
function scan(root) {
    const pkg = manifest(root);
    const scripts = new Set(names(pkg?.scripts));
    const deps = new Set(['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']
        .flatMap(key => names(pkg?.[key])));
    const engine = pkg?.engines?.node;
    // Only reason about major overlap for simple floors and single-major ranges.
    const range = typeof engine === 'string' && engine.length < 64
        ? engine.trim().match(/^(>=|\^|~|=)? *(\d{1,3})(?:\.(?:\d+|x)){0,2}$/) : null;
    const files = [];
    const issues = [];
    let checks = 0;
    for (const file of guides) {
        if (inspect(root, file) !== 'file')
            continue;
        files.push(file);
        const lines = readFileSync(join(root, file), 'utf8').split(/\r?\n/);
        let fence;
        for (const [index, text] of lines.entries()) {
            function check(rule, ok, message) {
                checks++;
                if (!ok)
                    issues.push({ file, line: index + 1, rule, message });
            }
            function command(ref) {
                const dep = ref.match(/^(?:\$\s+)?npm\s+(?:ls|list)\s+((?:@[\w.-]+\/)?[\w][\w.-]*)$/)?.[1];
                if (pkg && dep)
                    check('dependency', deps.has(dep), `Undeclared dependency: ${dep}`);
                const script = ref.match(/^(?:\$\s+)?(?:npm|pnpm|yarn|bun)\s+run\s+([\w][\w.:-]*)(?:\s|$)/)?.[1];
                if (pkg && script)
                    check('script', scripts.has(script), `Missing script: ${script}`);
            }
            const marker = text.trim().match(/^(`{3,}|~{3,})(.*)$/);
            if (fence) {
                if (marker && marker[1].startsWith(fence.marker) && !marker[2].trim())
                    fence = undefined;
                else if (fence.shell && !text.trimEnd().endsWith('# drift-ignore'))
                    command(text.trim());
                continue;
            }
            if (marker) {
                fence = { marker: marker[1], shell: /^(?:sh|bash|shell|zsh|console)?$/i.test(marker[2].trim()) };
                continue;
            }
            if (text.includes('<!-- drift-ignore -->'))
                continue;
            if (range) {
                for (const [, major] of text.matchAll(/\bnode(?:\.js)?\s+v?(\d{1,3})\b(?!\+|\.\d)/gi)) {
                    const ok = range[1] === '>=' ? Number(major) >= Number(range[2]) : major === range[2];
                    check('node', ok, `Node ${major} conflicts with engines.node ${range[0]}`);
                }
            }
            for (const match of text.matchAll(/`([^`]+)`|\]\(([^()\s]+)\)/g)) {
                const ref = match[1] ?? match[2];
                if (match[1])
                    command(ref.trim());
                const path = ref.split('#')[0];
                if (!/^[\w./-]+$/.test(path) || path.startsWith('//'))
                    continue;
                if (!match[2] && !path.includes('/') && !/^[\w.-]+\.(?:[cm]?[jt]sx?|py|go|rs|md|json|ya?ml|toml|sh|vue|css|html)$/.test(path))
                    continue;
                const target = match[2] && file.startsWith('.github/') && !path.startsWith('/')
                    ? `.github/${path}` : path;
                const kind = inspect(root, target);
                if (kind !== 'skip')
                    check('path', kind !== 'missing', `Missing path: ${path}`);
            }
        }
    }
    return { files, checks, issues };
}
const usage = 'Usage: driftcheck [directory] [--json]';
function main(args) {
    if (args.includes('--help') || args.includes('-h')) {
        console.log(`${usage}\nCheck ${guides.join(', ')} in one project.\nExit: 0 clean, 1 drift, 2 input error.`);
        return 0;
    }
    const paths = args.filter(arg => arg !== '--json');
    if (paths.length > 1 || paths[0]?.startsWith('-'))
        throw new Error(usage);
    const result = scan(realpathSync(paths[0] ?? '.'));
    const { files, issues, checks } = result;
    if (!files.length)
        throw new Error(`No guides found. Expected one of: ${guides.join(', ')}`);
    if (args.includes('--json')) {
        console.log(JSON.stringify(result, null, 2));
    }
    else {
        if (!checks)
            console.log('No supported references found.');
        for (const { file, line, message } of issues)
            console.log(`${file}:${line}  ${message}`);
        const n = issues.length;
        console.log(`${n} issue${n === 1 ? '' : 's'} · ${checks} check${checks === 1 ? '' : 's'}`);
    }
    return issues.length ? 1 : 0;
}
try {
    process.exitCode = main(process.argv.slice(2));
}
catch (error) {
    const message = error instanceof Error ? error.message : 'Scan failed';
    console.error(`drift: ${message.replace(/[\x00-\x1f\x7f-\x9f]/g, '?')}`);
    process.exitCode = 2;
}
