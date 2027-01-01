import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { app, defaultPolicy, normalizePolicy } from '../server/index.js';

test('normalizePolicy validates schema fields and defaults cleanly', () => {
  const base = defaultPolicy();
  assert.equal(base.autonomy, 'manual');
  assert.equal(base.spendCapUsd, 0);
  assert.deepEqual(base.approvalGates, ['execute_plan', 'archive', 'reset']);

  const updated = normalizePolicy({ autonomy: 'assisted', spendCapUsd: 25, approvalGates: ['execute_plan', 'reset'], notes: 'Keep local only.' }, base);
  assert.equal(updated.autonomy, 'manual', 'legacy assisted maps to manual');
  assert.equal(updated.spendCapUsd, 25);
  assert.deepEqual(updated.approvalGates, ['execute_plan', 'reset']);
  assert.equal(updated.notes, 'Keep local only.');

  assert.throws(() => normalizePolicy({ autonomy: 'reckless' }, base), /autonomy/);
  assert.throws(() => normalizePolicy({ spendCapUsd: -5 }, base), /non-negative/);
  assert.throws(() => normalizePolicy({ approvalGates: [''] }, base), /approvalGates/);
});

test('project policy endpoints and reset endpoint work end to end', async t => {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const createRes = await fetch(`${baseUrl}/api/projects`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Wave 2A Check', idea: 'Verify policy and reset' }),
  });
  assert.equal(createRes.status, 200);
  const created = await createRes.json();
  assert.equal(created.policy.autonomy, 'manual');

  const patchRes = await fetch(`${baseUrl}/api/projects/${created.id}/policy`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ autonomy: 'auto', spendCapUsd: 10, notes: 'Demo blackboard note' }),
  });
  assert.equal(patchRes.status, 200);
  const patched = await patchRes.json();
  assert.equal(patched.autonomy, 'auto');
  assert.equal(patched.spendCapUsd, 10);

  const getRes = await fetch(`${baseUrl}/api/projects/${created.id}/policy`);
  assert.equal(getRes.status, 200);
  assert.deepEqual(await getRes.json(), patched);

  const badPatch = await fetch(`${baseUrl}/api/projects/${created.id}/policy`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ spendCapUsd: -1 }),
  });
  assert.equal(badPatch.status, 400);

  const resetRes = await fetch(`${baseUrl}/api/projects/${created.id}/reset`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(resetRes.status, 200);
  const reset = await resetRes.json();
  assert.equal(reset.stage, 'Idea');
  assert.equal(reset.spec, '');
  assert.equal(reset.plan, '');
  assert.equal(reset.approved, false);
});
