import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkDeployOrigin } from '../scripts/guard-deploy-origin.mjs';
import { checkPreTool } from '../server/steward-hook.js';

test('release origin accepts only a clean main at the current published tip', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'build-release-test-'));
  const checkout = path.join(temp, 'checkout');
  const upstream = path.join(temp, 'upstream');
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    fs.mkdirSync(checkout);
    git(checkout, 'init', '--initial-branch=main');
    git(checkout, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--allow-empty', '-m', 'Initial fixture');
    git(temp, 'clone', '--bare', checkout, upstream);
    git(checkout, 'remote', 'add', 'origin', upstream);
    const commit = git(checkout, 'rev-parse', 'HEAD');
    assert.equal(checkDeployOrigin({ cwd: checkout }), commit);
    assert.throws(() => checkDeployOrigin({ cwd: checkout, expectedCommit: 'another commit' }), /changed/);
    fs.writeFileSync(path.join(checkout, 'untracked.txt'), 'fixture');
    assert.throws(() => checkDeployOrigin({ cwd: checkout }), /clean/);
    git(checkout, 'add', 'untracked.txt');
    assert.throws(() => checkDeployOrigin({ cwd: checkout }), /clean/);
    git(checkout, 'switch', '-c', 'feature');
    assert.throws(() => checkDeployOrigin({ cwd: checkout }), /on main/);
    git(checkout, 'switch', '--detach');
    assert.throws(() => checkDeployOrigin({ cwd: checkout }), /on main/);
    git(checkout, 'switch', 'main');
    git(checkout, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-m', 'Unpublished fixture');
    assert.throws(() => checkDeployOrigin({ cwd: checkout }), /published origin/);
    git(checkout, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    assert.throws(() => checkDeployOrigin({ cwd: checkout }), /published origin/);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('Vercel source builds fail closed and the shell hook vetoes direct production commands', () => {
  const config = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const [runner, script, flag] = config.buildCommand.split(' ');
  assert.equal(runner, 'node');
  const guarded = spawnSync(process.execPath, [script, flag], { encoding: 'utf8' });
  assert.equal(guarded.status, 1);
  assert.match(guarded.stderr, /Blocked Vercel source deployment/);
  const local = spawnSync(process.execPath, [script], { env: {}, encoding: 'utf8' });
  assert.equal(local.status, 0);
  for (const command of ['vercel --prod', 'npx vercel deploy --prebuilt --prod', 'vercel deploy --environment production', 'vercel deploy --target=production']) {
    assert.equal(checkPreTool({ command }).permission, 'deny', command);
  }
  assert.equal(checkPreTool({ command: 'vercel deploy' }).permission, 'allow');
});
