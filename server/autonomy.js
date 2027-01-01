// Per-project autonomy gate.
// Every project runs in one of two modes:
//   manual  background build jobs wait for a person to approve each one
//   auto    background build jobs run as soon as they are queued
// Older policies used supervised, assisted and autonomous. They still load:
// supervised and assisted map to manual, autonomous maps to auto.

export const AUTONOMY_MODES = Object.freeze(['manual', 'auto']);
const LEGACY = Object.freeze({ supervised: 'manual', assisted: 'manual', autonomous: 'auto' });
export const AWAITING = 'Awaiting approval';

export function normalizeAutonomy(value, fallback = 'manual') {
  if (value === undefined || value === null || value === '') {
    if (fallback === null) throw new Error('autonomy must be manual or auto');
    return fallback;
  }
  const key = String(value).trim().toLowerCase();
  if (AUTONOMY_MODES.includes(key)) return key;
  if (LEGACY[key]) return LEGACY[key];
  throw new Error('autonomy must be manual or auto');
}

// Decides whether one background job may start now.
// Returns { run, state, reason } where state is 'run', 'awaiting' or 'blocked'.
export function gateJob(project, job = {}) {
  if (!project) return { run: false, state: 'blocked', reason: 'Project not found' };
  if (project.archived) return { run: false, state: 'blocked', reason: 'Project is archived' };
  const policy = project.policy || {};
  const mode = normalizeAutonomy(policy.autonomy);
  const cap = Number(policy.spendCapUsd) || 0;
  const cost = Number(job.estimatedUsd) || 0;
  if (job.approvedAt) return { run: true, state: 'run', reason: 'Approved by a person' };
  if (mode === 'manual') return { run: false, state: 'awaiting', reason: 'Manual project: approve this job to run it' };
  if (cap > 0 && cost > cap) return { run: false, state: 'awaiting', reason: `Estimated cost ${Math.round(cost)} is above the cap of ${Math.round(cap)}` };
  return { run: true, state: 'run', reason: 'Auto project' };
}

// Status for a newly queued job.
export const initialStatus = (project, job) => (gateJob(project, job).run ? 'Queued' : AWAITING);

// Marks a waiting job approved. Returns the job.
export function approveJob(job, { by = 'owner', now = Date.now } = {}) {
  if (!job) throw new Error('Step not found');
  if (job.status !== AWAITING) throw new Error('Only steps awaiting approval can be approved');
  job.approvedAt = now();
  job.approvedBy = String(by).slice(0, 60);
  job.status = 'Queued';
  return job;
}

// When a project switches to auto, its waiting jobs are released. Returns released jobs.
export function releaseWaiting(project, jobs) {
  if (normalizeAutonomy(project?.policy?.autonomy) !== 'auto') return [];
  const released = [];
  for (const job of jobs) {
    if (job.projectId !== project.id || job.status !== AWAITING) continue;
    if (gateJob(project, job).run) { job.status = 'Queued'; released.push(job); }
  }
  return released;
}
