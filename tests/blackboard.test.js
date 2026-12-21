import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultBlackboard, validateBlackboard } from '../server/blackboard.js';

test('defaultBlackboard initializes safe policy defaults', () => {
  const bb = defaultBlackboard({ name: 'Atlas', idea: 'Ship a local tracker' });
  assert.equal(bb.schemaVersion, 1);
  assert.equal(bb.goal, 'Ship a local tracker');
  assert.equal(bb.policy.requireHumanApproval, true);
  assert.equal(bb.policy.allowShellCommands, false);
  assert.equal(bb.policy.maxParallelSteps, 3);
  assert.deepEqual(bb.constraints, []);
});

test('validateBlackboard enforces schema bounds and normalizes lists', () => {
  const valid = validateBlackboard({
    goal: 'Build offline sync',
    constraints: ['No external DB', '  ', 'Pass npm test'],
    policy: { requireHumanApproval: true, allowShellCommands: true, maxParallelSteps: 4, allowedPaths: ['frontend/', 'server/'] },
    decisions: ['Use JSON store'],
    artifacts: ['dist/index.html'],
  });
  assert.equal(valid.goal, 'Build offline sync');
  assert.deepEqual(valid.constraints, ['No external DB', 'Pass npm test']);
  assert.equal(valid.policy.maxParallelSteps, 4);
  assert.equal(valid.policy.allowShellCommands, true);
  assert.deepEqual(valid.policy.allowedPaths, ['frontend/', 'server/']);

  assert.throws(() => validateBlackboard(null), /JSON object/);
  assert.throws(() => validateBlackboard({ policy: { maxParallelSteps: 42 } }), /between 1 and 10/);
});
