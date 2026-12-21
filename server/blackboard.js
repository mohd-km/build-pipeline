// Optional per-project JSON blackboard & execution policy schema.

const MAX_ITEMS = 30;
const MAX_TEXT = 500;

function cleanList(list, limit = MAX_ITEMS) {
  if (!Array.isArray(list)) return [];
  return list
    .map(item => String(item ?? '').trim().slice(0, MAX_TEXT))
    .filter(Boolean)
    .slice(0, limit);
}

export function defaultBlackboard(project = {}) {
  return {
    schemaVersion: 1,
    goal: String(project.idea || project.name || '').trim().slice(0, MAX_TEXT),
    constraints: [],
    policy: {
      requireHumanApproval: true,
      allowShellCommands: false,
      maxParallelSteps: 3,
      allowedPaths: [],
    },
    decisions: [],
    artifacts: [],
    updatedAt: Date.now(),
  };
}

export function validateBlackboard(input, project = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Blackboard must be a JSON object.');
  }
  const base = defaultBlackboard(project);
  const rawPolicy = input.policy && typeof input.policy === 'object' && !Array.isArray(input.policy)
    ? input.policy
    : {};
  const maxParallel = Number(rawPolicy.maxParallelSteps ?? base.policy.maxParallelSteps);
  if (!Number.isFinite(maxParallel) || maxParallel < 1 || maxParallel > 10) {
    throw new Error('policy.maxParallelSteps must be an integer between 1 and 10.');
  }
  return {
    schemaVersion: 1,
    goal: typeof input.goal === 'string' ? input.goal.trim().slice(0, MAX_TEXT) : base.goal,
    constraints: cleanList(input.constraints ?? base.constraints),
    policy: {
      requireHumanApproval: rawPolicy.requireHumanApproval === undefined
        ? base.policy.requireHumanApproval
        : Boolean(rawPolicy.requireHumanApproval),
      allowShellCommands: rawPolicy.allowShellCommands === undefined
        ? base.policy.allowShellCommands
        : Boolean(rawPolicy.allowShellCommands),
      maxParallelSteps: Math.round(maxParallel),
      allowedPaths: cleanList(rawPolicy.allowedPaths ?? base.policy.allowedPaths, 20),
    },
    decisions: cleanList(input.decisions ?? base.decisions),
    artifacts: cleanList(input.artifacts ?? base.artifacts),
    updatedAt: Date.now(),
  };
}
