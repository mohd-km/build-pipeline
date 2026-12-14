#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function isInsideRoot(root, candidate) {
  const rel = path.relative(root, candidate);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export function verifyFiles(relOrAbsPaths, { root = DEFAULT_ROOT } = {}) {
  const baseRoot = path.resolve(root);
  const missing = [];
  const empty = [];
  const syntaxFailed = [];
  const blocked = [];
  const checked = [];

  for (const raw of relOrAbsPaths || []) {
    const p = String(raw || '').trim();
    if (!p) continue;
    const abs = path.isAbsolute(p) ? path.resolve(p) : path.resolve(baseRoot, p);
    if (!isInsideRoot(baseRoot, abs)) {
      blocked.push(p);
      continue;
    }
    if (!fs.existsSync(abs)) {
      missing.push(p);
      continue;
    }
    const stat = fs.statSync(abs);
    if (stat.isFile() && stat.size === 0) {
      empty.push(p);
      continue;
    }
    if (stat.isFile() && /\.(cjs|mjs|js)$/.test(abs)) {
      try {
        execFileSync(process.execPath, ['--check', abs], { stdio: 'pipe', timeout: 5000, windowsHide: true });
      } catch (e) {
        syntaxFailed.push(`${p}: ${(e.stderr || e.message || 'syntax error').toString().trim()}`);
        continue;
      }
    } else if (stat.isFile() && /\.json$/i.test(abs)) {
      try {
        JSON.parse(fs.readFileSync(abs, 'utf8'));
      } catch (e) {
        syntaxFailed.push(`${p}: ${e.message}`);
        continue;
      }
    }
    checked.push(p);
  }

  const ok = missing.length === 0 && empty.length === 0 && syntaxFailed.length === 0 && blocked.length === 0;
  return { ok, checked, missing, empty, syntaxFailed, blocked };
}

export function extractFileClaims(text) {
  const s = String(text || '');
  const found = new Set();
  const rx = /\b((?:server|frontend|tests|src|scripts|docs|config)\/[A-Za-z0-9_.\-\/]+\.(?:md|cjs|mjs|js|ts|jsx|tsx|py|json|css|html)|package\.json|README\.md)\b/g;
  let m;
  while ((m = rx.exec(s)) !== null) found.add(m[1]);
  return [...found];
}

export function checkOutputClaims(text, options = {}) {
  return verifyFiles(extractFileClaims(text), options);
}

export function runSelftest(options = {}) {
  const root = options.root || DEFAULT_ROOT;
  const passRes = verifyFiles(['server/result-gate.js', 'package.json'], { root });
  const failRes = verifyFiles(['server/nonexistent_ghost_file_12345.js'], { root });
  const escapeRes = verifyFiles(['../outside-root.js'], { root });
  const ok = passRes.ok && !failRes.ok && failRes.missing.length === 1 && !escapeRes.ok && escapeRes.blocked.length === 1;
  return { ok, selftest: ok ? 'PASS' : 'FAIL', checked: passRes.checked };
}

function main(argv = process.argv.slice(2)) {
  const rootIdx = argv.indexOf('--root');
  const root = rootIdx !== -1 && argv[rootIdx + 1] ? path.resolve(argv[rootIdx + 1]) : DEFAULT_ROOT;

  if (argv.includes('--selftest')) {
    const res = runSelftest({ root });
    console.log(JSON.stringify(res, null, 2));
    process.exitCode = res.ok ? 0 : 1;
    return;
  }

  const fIdx = argv.indexOf('--files');
  if (fIdx !== -1 && argv[fIdx + 1]) {
    const res = verifyFiles(argv[fIdx + 1].split(','), { root });
    console.log(JSON.stringify(res, null, 2));
    process.exitCode = res.ok ? 0 : 3;
    return;
  }

  const tIdx = argv.indexOf('--text');
  const rIdx = argv.indexOf('--reply-text');
  const textIdx = tIdx !== -1 ? tIdx : rIdx;
  if (textIdx !== -1 && argv[textIdx + 1] !== undefined) {
    const res = checkOutputClaims(argv[textIdx + 1], { root });
    console.log(JSON.stringify(res, null, 2));
    process.exitCode = res.ok ? 0 : 3;
    return;
  }

  console.error('Usage: node server/result-gate.js --files a,b | --text "..." | --selftest [--root <dir>]');
  process.exitCode = 2;
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  main();
}
