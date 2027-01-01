// Diff preview drawer contract and 1-tap artifact revert.
//
// Drawer contract (version 1), returned by buildDiffPreview and GET /api/steps/:id/diff:
// {
//   version: 1,
//   files: [ { path, status: 'added' | 'deleted' | 'modified' | 'unchanged', additions, deletions,
//              hunks: [ { oldStart, oldLines, newStart, newLines, lines: [ { op: ' ' | '+' | '-', text } ] } ] } ],
//   totals: { files, additions, deletions }
// }
// A drawer renders files as a list, hunks as blocks and lines by op. Nothing else is needed.

const MAX_CELLS = 4_000_000;

export function lineDiff(before = '', after = '') {
  const a = String(before).split('\n'), b = String(after).split('\n');
  if (before === '') a.length = 0;
  if (after === '') b.length = 0;
  if (a.length * b.length > MAX_CELLS) {
    return [...a.map(text => ({ op: '-', text })), ...b.map(text => ({ op: '+', text }))];
  }
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push({ op: ' ', text: a[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push({ op: '-', text: a[i++] });
    else ops.push({ op: '+', text: b[j++] });
  }
  while (i < n) ops.push({ op: '-', text: a[i++] });
  while (j < m) ops.push({ op: '+', text: b[j++] });
  return ops;
}

export function buildHunks(ops, context = 3) {
  const hunks = [];
  let oldLine = 1, newLine = 1, current = null, trailing = 0;
  ops.forEach((line, idx) => {
    const changed = line.op !== ' ';
    const nearChange = changed || ops.slice(idx + 1, idx + 1 + context).some(o => o.op !== ' ');
    if (nearChange || (current && trailing < context)) {
      if (!current) {
        current = { oldStart: oldLine, oldLines: 0, newStart: newLine, newLines: 0, lines: [] };
        hunks.push(current);
      }
      current.lines.push(line);
      if (line.op !== '+') current.oldLines++;
      if (line.op !== '-') current.newLines++;
      trailing = changed || nearChange ? 0 : trailing + 1;
    } else current = null;
    if (line.op !== '+') oldLine++;
    if (line.op !== '-') newLine++;
  });
  return hunks;
}

const safePath = p => {
  const value = String(p ?? '').trim();
  if (!value || value.length > 300 || value.includes('\0')) throw new Error('Each change needs a path');
  return value;
};

// changes: [{ path, before, after }] where before or after may be null for added or deleted files.
export function buildDiffPreview(changes, { context = 3 } = {}) {
  if (!Array.isArray(changes)) throw new Error('Provide a list of changes');
  const files = changes.map(change => {
    const path = safePath(change.path);
    const before = change.before ?? null, after = change.after ?? null;
    const status = before === null && after !== null ? 'added' : after === null && before !== null ? 'deleted' : before === after ? 'unchanged' : 'modified';
    const ops = lineDiff(before ?? '', after ?? '');
    const additions = ops.filter(o => o.op === '+').length, deletions = ops.filter(o => o.op === '-').length;
    return { path, status, additions, deletions, hunks: status === 'unchanged' ? [] : buildHunks(ops, context) };
  });
  return {
    version: 1,
    files,
    totals: { files: files.filter(f => f.status !== 'unchanged').length, additions: files.reduce((s, f) => s + f.additions, 0), deletions: files.reduce((s, f) => s + f.deletions, 0) },
  };
}

export function validateDiffPreview(preview) {
  const errors = [];
  if (!preview || preview.version !== 1) return ['version must be 1'];
  if (!Array.isArray(preview.files)) errors.push('files must be an array');
  for (const [i, f] of (preview.files || []).entries()) {
    if (typeof f.path !== 'string' || !f.path) errors.push(`files[${i}].path is required`);
    if (!['added', 'deleted', 'modified', 'unchanged'].includes(f.status)) errors.push(`files[${i}].status is invalid`);
    if (!Number.isInteger(f.additions) || !Number.isInteger(f.deletions)) errors.push(`files[${i}] counts must be whole numbers`);
    for (const h of f.hunks || []) {
      if (!h.lines?.every(l => [' ', '+', '-'].includes(l.op) && typeof l.text === 'string')) errors.push(`files[${i}] has an invalid line`);
      if (h.lines && h.oldLines !== h.lines.filter(l => l.op !== '+').length) errors.push(`files[${i}] oldLines does not match`);
      if (h.lines && h.newLines !== h.lines.filter(l => l.op !== '-').length) errors.push(`files[${i}] newLines does not match`);
    }
  }
  if (!preview.totals || !Number.isInteger(preview.totals.additions)) errors.push('totals are required');
  return errors;
}

export function toUnifiedDiff(preview) {
  return preview.files.filter(f => f.status !== 'unchanged').map(f => [
    `--- ${f.status === 'added' ? '/dev/null' : `a/${f.path}`}`,
    `+++ ${f.status === 'deleted' ? '/dev/null' : `b/${f.path}`}`,
    ...f.hunks.flatMap(h => [`@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@`, ...h.lines.map(l => l.op + l.text)]),
  ].join('\n')).join('\n');
}

// Versioned artifact store. Versions are never deleted: a revert adds a new version
// that copies the one before, so a revert can itself be reverted.
export function createArtifactStore(state, { now = Date.now, maxVersions = 50 } = {}) {
  if (!state || typeof state !== 'object') throw new Error('Artifact store needs a state object');
  state.artifacts ||= [];
  const list = (projectId, key) => state.artifacts.filter(a => a.projectId === projectId && a.key === key).sort((x, y) => x.version - y.version);
  const store = {
    record({ projectId, key, content, stepId = null, note = '' }) {
      if (!projectId || !key) throw new Error('Artifacts need a project and key');
      if (typeof content !== 'string') throw new Error('Artifact content must be text');
      const history = list(projectId, key);
      const artifact = { id: `${projectId}:${key}:${(history.at(-1)?.version || 0) + 1}`, projectId, key, version: (history.at(-1)?.version || 0) + 1, content, stepId, note, createdAt: now() };
      state.artifacts.push(artifact);
      const overflow = list(projectId, key).slice(0, -maxVersions);
      if (overflow.length) state.artifacts = state.artifacts.filter(a => !overflow.includes(a));
      return artifact;
    },
    history: list,
    current(projectId, key) { return list(projectId, key).at(-1) || null; },
    diff(projectId, key) {
      const history = list(projectId, key);
      const cur = history.at(-1), prev = history.at(-2);
      return buildDiffPreview([{ path: key, before: prev ? prev.content : null, after: cur ? cur.content : null }]);
    },
    // 1-tap revert: restores the version before the current one.
    revert(projectId, key, { toVersion } = {}) {
      const history = list(projectId, key);
      if (!history.length) throw new Error('Nothing to revert');
      const cur = history.at(-1);
      const target = toVersion ? history.find(a => a.version === toVersion) : history.at(-2);
      if (toVersion && !target) throw new Error('That version does not exist');
      const content = target ? target.content : '';
      const artifact = store.record({ projectId, key, content, stepId: cur.stepId, note: target ? `Reverted to version ${target.version}` : 'Reverted to empty' });
      return { artifact, from: cur.version, to: target ? target.version : 0, emptied: !target };
    },
  };
  return store;
}
