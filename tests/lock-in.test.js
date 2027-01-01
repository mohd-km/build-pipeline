import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { normalizeAutonomy, gateJob, initialStatus, approveJob, releaseWaiting, AWAITING } from '../server/autonomy.js';
import { createSteerBus, applySteer, runWithSteer } from '../server/steer.js';
import { lineDiff, buildDiffPreview, validateDiffPreview, toUnifiedDiff, createArtifactStore } from '../server/diff-preview.js';
import { evaluateReviewGate, evaluateCleanMain, collectGitFacts, releaseGate, parseReviewReply, adversarialReviewPrompt } from '../server/review-gate.js';

test('autonomy normalises manual, auto and legacy values', () => {
  assert.equal(normalizeAutonomy('Manual'), 'manual');
  assert.equal(normalizeAutonomy('auto'), 'auto');
  assert.equal(normalizeAutonomy('supervised'), 'manual');
  assert.equal(normalizeAutonomy('assisted'), 'manual');
  assert.equal(normalizeAutonomy('autonomous'), 'auto');
  assert.equal(normalizeAutonomy(undefined), 'manual');
  assert.throws(() => normalizeAutonomy('reckless'), /manual or auto/);
  assert.throws(() => normalizeAutonomy('', null), /manual or auto/);
});

test('gateJob holds manual jobs, runs auto jobs and respects the spend cap', () => {
  const manual = { id: 'p1', policy: { autonomy: 'manual' } };
  const auto = { id: 'p2', policy: { autonomy: 'auto', spendCapUsd: 5 } };
  assert.equal(gateJob(manual, {}).state, 'awaiting');
  assert.equal(gateJob(manual, { approvedAt: 1 }).run, true);
  assert.equal(gateJob(auto, {}).run, true);
  assert.equal(gateJob(auto, { estimatedUsd: 9 }).state, 'awaiting');
  assert.equal(gateJob({ ...auto, archived: true }, {}).state, 'blocked');
  assert.equal(gateJob(null).state, 'blocked');
  assert.equal(initialStatus(manual, {}), AWAITING);
  assert.equal(initialStatus(auto, {}), 'Queued');
});

test('approveJob and releaseWaiting move waiting jobs to the queue', () => {
  const job = { id: 's1', projectId: 'p1', status: AWAITING };
  approveJob(job, { now: () => 42 });
  assert.equal(job.status, 'Queued');
  assert.equal(job.approvedAt, 42);
  assert.throws(() => approveJob(job), /awaiting approval/);
  const jobs = [{ projectId: 'p1', status: AWAITING }, { projectId: 'p2', status: AWAITING }, { projectId: 'p1', status: 'Failed' }];
  assert.equal(releaseWaiting({ id: 'p1', policy: { autonomy: 'manual' } }, jobs).length, 0);
  assert.equal(releaseWaiting({ id: 'p1', policy: { autonomy: 'auto' } }, jobs).length, 1);
  assert.equal(jobs[0].status, 'Queued');
  assert.equal(jobs[1].status, AWAITING);
});

test('steer bus queues notes and the runner re-runs when notes land mid-flight', async () => {
  const bus = createSteerBus({ maxPerJob: 3 });
  assert.throws(() => bus.steer('j', ''), /Write a steer note/);
  bus.steer('j', 'Use SQLite');
  const seen = [];
  const run = await runWithSteer('j', async notes => {
    seen.push(notes.map(n => n.text));
    if (seen.length === 1) bus.steer('j', 'Add tests');
    return `round ${seen.length}`;
  }, { bus });
  assert.deepEqual(seen, [['Use SQLite'], ['Use SQLite', 'Add tests']]);
  assert.equal(run.rounds, 2);
  assert.equal(run.output, 'round 2');
  assert.equal(bus.pending('j').length, 0);
  assert.equal(bus.applied('j').length, 2);
  assert.match(applySteer('Build login', run.notes), /latest note wins[\s\S]*1\. Use SQLite\n2\. Add tests/);
  assert.equal(applySteer('x', []), 'x');
  bus.steer('k', 'a'); bus.steer('k', 'b'); bus.steer('k', 'c');
  assert.throws(() => bus.steer('k', 'd'), /Too many/);
  const capped = await runWithSteer('m', async () => { bus.steer('m', 'again'); return 'x'; }, { bus, maxRounds: 2 });
  assert.equal(capped.rounds, 2, 'round cap stops endless steering');
  assert.equal((await runWithSteer('z', async () => 'plain')).output, 'plain');
});

test('diff preview follows the drawer contract', () => {
  const ops = lineDiff('a\nb\nc', 'a\nB\nc\nd');
  assert.deepEqual(ops.map(o => o.op).join(''), ' -+ +');
  const preview = buildDiffPreview([
    { path: 'src/app.js', before: 'one\ntwo\nthree', after: 'one\n2\nthree\nfour' },
    { path: 'new.txt', before: null, after: 'hello' },
    { path: 'old.txt', before: 'bye', after: null },
    { path: 'same.txt', before: 'x', after: 'x' },
  ]);
  assert.deepEqual(validateDiffPreview(preview), []);
  assert.deepEqual(preview.files.map(f => f.status), ['modified', 'added', 'deleted', 'unchanged']);
  assert.deepEqual(preview.totals, { files: 3, additions: 3, deletions: 2 });
  const unified = toUnifiedDiff(preview);
  assert.match(unified, /--- a\/src\/app.js\n\+\+\+ b\/src\/app.js\n@@ -1,3 \+1,4 @@/);
  assert.match(unified, /--- \/dev\/null\n\+\+\+ b\/new.txt/);
  assert.doesNotMatch(unified, /same.txt/);
  assert.ok(validateDiffPreview({ version: 2 }).length);
  assert.throws(() => buildDiffPreview([{ path: '' }]), /path/);
  const far = buildDiffPreview([{ path: 'f', before: Array.from({ length: 30 }, (_, i) => `l${i}`).join('\n'), after: Array.from({ length: 30 }, (_, i) => (i === 2 || i === 25 ? `x${i}` : `l${i}`)).join('\n') }]);
  assert.equal(far.files[0].hunks.length, 2, 'distant changes split into separate hunks');
});

test('artifact store keeps versions and reverts in one call', () => {
  const state = {};
  let t = 0;
  const store = createArtifactStore(state, { now: () => ++t });
  assert.throws(() => store.revert('p', 'k'), /Nothing to revert/);
  store.record({ projectId: 'p', key: 'k', content: 'v1' });
  store.record({ projectId: 'p', key: 'k', content: 'v2' });
  assert.equal(store.diff('p', 'k').files[0].status, 'modified');
  const back = store.revert('p', 'k');
  assert.equal(back.from, 2);
  assert.equal(back.to, 1);
  assert.equal(store.current('p', 'k').content, 'v1');
  assert.equal(store.history('p', 'k').length, 3, 'revert adds a version instead of deleting one');
  const redo = store.revert('p', 'k');
  assert.equal(store.current('p', 'k').content, 'v2', 'a revert can be reverted');
  assert.equal(redo.to, 3 - 1);
  assert.equal(store.revert('p', 'k', { toVersion: 1 }).artifact.content, 'v1');
  assert.throws(() => store.revert('p', 'k', { toVersion: 99 }), /does not exist/);
  store.record({ projectId: 'p', key: 'solo', content: 'only' });
  assert.equal(store.revert('p', 'solo').emptied, true);
  const small = createArtifactStore({}, { maxVersions: 2 });
  for (const c of ['a', 'b', 'c']) small.record({ projectId: 'p', key: 'k', content: c });
  assert.equal(small.history('p', 'k').length, 2);
});

test('review gate needs a different harness, the current head and no serious findings', () => {
  const head = 'h1';
  const base = { author: { harness: 'codex' }, headSha: head };
  assert.equal(evaluateReviewGate({ ...base, reviews: [{ harness: 'claude', verdict: 'approve', headSha: head }] }).pass, true);
  const self = evaluateReviewGate({ ...base, reviews: [{ harness: 'Codex', verdict: 'approve', headSha: head }] });
  assert.equal(self.pass, false);
  assert.equal(self.ignored[0].why, 'same harness as author');
  const stale = evaluateReviewGate({ ...base, reviews: [{ harness: 'claude', verdict: 'approve', headSha: 'old' }] });
  assert.equal(stale.pass, false);
  assert.match(stale.ignored[0].why, /stale/);
  const high = evaluateReviewGate({ ...base, reviews: [{ harness: 'gemini', verdict: 'approve', headSha: head, findings: [{ severity: 'high', note: 'drops rows' }] }] });
  assert.equal(high.pass, false);
  assert.match(high.reasons.join(' '), /high issue: drops rows/);
  const blocked = evaluateReviewGate({ ...base, reviews: [{ harness: 'claude', verdict: 'approve', headSha: head }, { harness: 'gemini', verdict: 'block', headSha: head }] });
  assert.equal(blocked.pass, false);
  const two = evaluateReviewGate({ ...base, policy: { minReviewers: 2 }, reviews: [{ harness: 'claude', verdict: 'approve', headSha: head }, { harness: 'claude', verdict: 'approve', headSha: head }] });
  assert.equal(two.pass, false, 'two reviews from one harness count once');
  assert.equal(evaluateReviewGate({ reviews: [] }).pass, false);
  assert.throws(() => evaluateReviewGate({ ...base, policy: { blockOn: 'huge' } }), /blockOn/);
});

test('review replies parse safely and the prompt asks for failures', () => {
  const ok = parseReviewReply('Here you go {"verdict":"approve","findings":[{"severity":"low","note":"typo"}]}', { harness: 'claude', headSha: 'h' });
  assert.equal(ok.verdict, 'approve');
  assert.equal(ok.findings[0].severity, 'low');
  const bad = parseReviewReply('looks fine to me', { harness: 'claude' });
  assert.equal(bad.verdict, 'changes');
  assert.match(adversarialReviewPrompt({ diff: '+x', authorHarness: 'codex' }), /find reasons it should not ship/);
});

test('clean-main guard and release gate block unsafe deploys', () => {
  assert.equal(evaluateCleanMain({ branch: 'main', dirty: [], head: 'a', remoteHead: 'a' }).ok, true);
  const bad = evaluateCleanMain({ branch: 'feat', dirty: ['?? x'], head: 'a', remoteHead: 'b' });
  assert.equal(bad.reasons.length, 3);
  assert.match(evaluateCleanMain({ branch: 'main', head: 'a', remoteHead: '' }).reasons[0], /could not be read/);
  const outputs = { 'branch --show-current': 'main', 'status --porcelain --untracked-files=all': '', 'rev-parse HEAD': 'abc', 'ls-remote --exit-code origin refs/heads/main': 'abc\trefs/heads/main' };
  const facts = collectGitFacts({ run: (...args) => outputs[args.join(' ')] });
  assert.deepEqual(facts, { branch: 'main', dirty: [], head: 'abc', remoteHead: 'abc', mainBranch: 'main' });
  const review = { author: { harness: 'codex' }, headSha: 'abc', reviews: [{ harness: 'claude', verdict: 'approve', headSha: 'abc' }] };
  assert.equal(releaseGate({ review, git: facts }).ok, true);
  assert.equal(releaseGate({ review, git: { ...facts, dirty: [' M a'] } }).ok, false);
  assert.equal(releaseGate({ review, stage: 'merge' }).ok, true, 'merge stage skips the git check');
});

test('review-gate CLI selftest passes', async () => {
  const child = spawn(process.execPath, ['server/review-gate.js', '--selftest']);
  let out = '';
  child.stdout.on('data', d => { out += d; });
  const code = await new Promise(resolve => child.on('exit', resolve));
  assert.equal(code, 0);
  assert.equal(JSON.parse(out).ok, true);
});

test('server runs the manual gate, steer, diff, revert and release check end to end', async t => {
  const port = 4400 + Math.floor(Math.random() * 400);
  const child = spawn(process.execPath, ['server/index.js', '--demo'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => child.kill());
  await new Promise((resolve, reject) => {
    child.stdout.on('data', d => { if (String(d).includes('127.0.0.1')) resolve(); });
    child.once('exit', code => reject(new Error(`server exited ${code}`)));
  });
  const base = `http://127.0.0.1:${port}`;
  const call = async (p, body, method = 'POST') => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
  const state = async () => (await call('/api/state', undefined, 'GET')).data;
  const waitFor = async (id, status) => {
    for (let i = 0; i < 60; i++) {
      const s = (await state()).steps.find(x => x.id === id);
      if (s?.status === status) return s;
      await new Promise(r => setTimeout(r, 100));
    }
    throw new Error(`step ${id} never reached ${status}`);
  };
  const project = (await state()).projects.find(p => p.stage === 'Building');
  assert.equal(project.policy.autonomy, 'manual');

  const [first] = (await call(`/api/projects/${project.id}/steps`, { titles: ['Add login'] })).data;
  assert.equal(first.status, 'Awaiting approval', 'manual project holds the job');
  await new Promise(r => setTimeout(r, 200));
  assert.equal((await state()).steps.find(s => s.id === first.id).status, 'Awaiting approval', 'job does not start on its own');
  const steer = await call(`/api/steps/${first.id}/steer`, { text: 'Use passkeys' });
  assert.equal(steer.data.pending, 1);
  assert.equal((await call(`/api/steps/${first.id}/approve`, {})).status, 200);
  const done = await waitFor(first.id, 'Completed');
  assert.match(done.output, /Use passkeys/, 'steer note reached the job');
  assert.equal((await call(`/api/steps/${first.id}/steer`, { text: 'late' })).status, 400);

  const diff1 = (await call(`/api/steps/${first.id}/diff`, undefined, 'GET')).data;
  assert.equal(diff1.version, 1);
  assert.equal(diff1.files[0].status, 'added');

  assert.equal((await call(`/api/projects/${project.id}/policy`, { autonomy: 'auto' }, 'PATCH')).data.autonomy, 'auto');
  const [second] = (await call(`/api/projects/${project.id}/steps`, { titles: ['Add login'] })).data;
  assert.ok(['Queued', 'Running'].includes(second.status), 'auto project runs without approval');
  const redone = await waitFor(second.id, 'Completed');
  const diff2 = (await call(`/api/steps/${second.id}/diff`, undefined, 'GET')).data;
  assert.equal(diff2.files[0].status, 'modified');
  const revert = (await call(`/api/steps/${second.id}/revert`, {})).data;
  assert.equal(revert.to, 1);
  assert.equal(revert.content, done.output);
  assert.notEqual(revert.content, redone.output);
  const after = (await state()).projects.find(p => p.id === project.id).deliverables.find(d => d.stepId === second.id);
  assert.equal(after.content, done.output, 'deliverable shows the reverted content');

  const review = { author: { harness: 'codex' }, headSha: 'h', reviews: [{ harness: 'codex', verdict: 'approve', headSha: 'h' }] };
  assert.equal((await call(`/api/projects/${project.id}/release-check`, { review, stage: 'merge' })).data.ok, false);
  review.reviews.push({ harness: 'claude', verdict: 'approve', headSha: 'h' });
  assert.equal((await call(`/api/projects/${project.id}/release-check`, { review, stage: 'merge' })).data.ok, true);
  assert.equal((await call(`/api/projects/${project.id}/release-check`, { review, stage: 'deploy' })).status, 400);

  await call(`/api/projects/${project.id}/policy`, { autonomy: 'manual' }, 'PATCH');
  const [third] = (await call(`/api/projects/${project.id}/steps`, { titles: ['Remove me'] })).data;
  assert.equal((await call(`/api/steps/${third.id}/delete`, {})).status, 200, 'waiting steps can be removed');
});
