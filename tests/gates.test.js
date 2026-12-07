import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { verifyFiles, extractFileClaims, checkOutputClaims, runSelftest as runResultGateSelftest } from '../server/result-gate.js';
import { checkPreTool, checkPrePrompt, checkStop, MAX_INLINE_CHARS, runSelftest as runStewardSelftest } from '../server/steward-hook.js';
import { app } from '../server/index.js';

function withTempWorkspace(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-pipeline-gates-'));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}\n');
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('result-gate verifies existing valid files and rejects missing, empty, invalid syntax, and traversal paths', () => {
  withTempWorkspace(dir => {
    fs.mkdirSync(path.join(dir, 'server'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'server/ok.js'), 'export const answer = 42;\n');
    fs.writeFileSync(path.join(dir, 'server/empty.js'), '');
    fs.writeFileSync(path.join(dir, 'server/broken.js'), 'export const = ;\n');
    fs.writeFileSync(path.join(dir, 'server/bad.json'), '{not-valid-json');

    const good = verifyFiles(['server/ok.js'], { root: dir });
    assert.equal(good.ok, true);
    assert.deepEqual(good.checked, ['server/ok.js']);

    const bad = verifyFiles(
      ['server/ok.js', 'server/missing.js', 'server/empty.js', 'server/broken.js', 'server/bad.json', '../escape.js'],
      { root: dir }
    );
    assert.equal(bad.ok, false);
    assert.deepEqual(bad.checked, ['server/ok.js']);
    assert.deepEqual(bad.missing, ['server/missing.js']);
    assert.deepEqual(bad.empty, ['server/empty.js']);
    assert.equal(bad.syntaxFailed.length, 2);
    assert.deepEqual(bad.blocked, ['../escape.js']);
  });
});

test('result-gate extracts and verifies file claims from reply text', () => {
  const claims = extractFileClaims('Updated `server/engine.js`, `tests/gates.test.js`, and `package.json`.');
  assert.deepEqual(claims.sort(), ['package.json', 'server/engine.js', 'tests/gates.test.js']);

  const okRes = checkOutputClaims('Verified `server/result-gate.js` and `package.json`.');
  assert.equal(okRes.ok, true);

  const failRes = checkOutputClaims('Created `server/does-not-exist.js`.');
  assert.equal(failRes.ok, false);
  assert.deepEqual(failRes.missing, ['server/does-not-exist.js']);
});

test('steward-hook vetoes destructive shell commands and allows safe commands', () => {
  const blocked = [
    'rm -rf /',
    'rmdir /s /q C:\\Windows',
    'git push origin main --force',
    'git push -f origin feature',
    'git push origin main',
    'git push master',
    'pkill -f node',
    'cat .env',
    'Get-Content config/auth/secret.json',
  ];
  for (const command of blocked) {
    const res = checkPreTool({ command });
    assert.equal(res.permission, 'deny', `Expected deny for: ${command}`);
    assert.ok(res.rule);
    assert.match(res.reason, /Blocked by pre-flight shell veto/);
  }

  const allowed = ['git status', 'npm test', 'git push origin release/gates', 'node server/result-gate.js --selftest'];
  for (const command of allowed) {
    const res = checkPreTool({ command });
    assert.equal(res.permission, 'allow', `Expected allow for: ${command}`);
  }
});

test('steward-hook pre-prompt respects inline token cap and stop gate evaluates cleanly', () => {
  const ctx = checkPrePrompt({});
  assert.ok(ctx.additional_context.length > 0);
  assert.ok(ctx.additional_context.length <= MAX_INLINE_CHARS);

  const stopOk = checkStop({});
  assert.equal(stopOk.allow_close, true);
  assert.equal(runResultGateSelftest().ok, true);
  assert.equal(runStewardSelftest().ok, true);
});

test('CLI selftests for result-gate and steward-hook exit cleanly', () => {
  const out1 = execFileSync(process.execPath, ['server/result-gate.js', '--selftest'], { encoding: 'utf8' });
  assert.equal(JSON.parse(out1).selftest, 'PASS');

  const out2 = execFileSync(process.execPath, ['server/steward-hook.js', '--selftest'], { encoding: 'utf8' });
  assert.equal(JSON.parse(out2).selftest, 'PASS');
});

test('HTTP gate endpoints evaluate readback and pre-tool vetoes', async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const r1 = await fetch(`${base}/api/gates/result`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ files: ['server/result-gate.js', 'package.json'] }),
    });
    assert.equal(r1.status, 200);
    const d1 = await r1.json();
    assert.equal(d1.ok, true);

    const r2 = await fetch(`${base}/api/gates/pre-tool`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ command: 'git push origin main --force' }),
    });
    assert.equal(r2.status, 200);
    const d2 = await r2.json();
    assert.equal(d2.permission, 'deny');
    assert.equal(d2.rule, 'git-force-push');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
