// Cross-harness adversarial review gate and clean-main release guard.
//
// Review gate: work written by one coding agent (the author harness) must be reviewed by
// agents running in different harnesses before it can merge or deploy. Reviews count only
// when they are from another harness, were made against the current head commit and find
// no issue at or above the blocking severity. Any counted "block" verdict fails the gate.
//
// Clean-main guard: a deploy runs only from a checkout on main with no local changes
// whose head matches the published origin/main tip.
//
// CLI:
//   node server/review-gate.js --selftest
//   node server/review-gate.js --reviews reviews.json [--repo .] [--skip-git]
// reviews.json: { "author": { "harness": "codex" }, "headSha": "<sha>", "reviews": [ ... ], "policy": { ... } }

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SEVERITIES = Object.freeze(['low', 'medium', 'high', 'critical']);
export const DEFAULT_REVIEW_POLICY = Object.freeze({ minReviewers: 1, requireDifferentHarness: true, blockOn: 'high', requireHeadMatch: true });
const rank = s => SEVERITIES.indexOf(String(s || '').toLowerCase());
const norm = s => String(s || '').trim().toLowerCase();

export function evaluateReviewGate({ author = {}, reviews = [], headSha = '', policy = {} } = {}) {
  const rules = { ...DEFAULT_REVIEW_POLICY, ...policy };
  if (rank(rules.blockOn) < 0) throw new Error('blockOn must be low, medium, high or critical');
  const reasons = [];
  const counted = [];
  const ignored = [];
  if (!norm(author.harness)) reasons.push('Author harness is unknown');
  for (const review of Array.isArray(reviews) ? reviews : []) {
    const harness = norm(review.harness);
    if (!harness) { ignored.push({ review, why: 'no harness' }); continue; }
    if (rules.requireDifferentHarness && harness === norm(author.harness)) { ignored.push({ review, why: 'same harness as author' }); continue; }
    if (rules.requireHeadMatch && headSha && review.headSha !== headSha) { ignored.push({ review, why: 'stale: reviewed an older commit' }); continue; }
    counted.push(review);
  }
  const blocking = counted.flatMap(r => (r.findings || []).filter(f => rank(f.severity) >= rank(rules.blockOn)).map(f => ({ harness: r.harness, ...f })));
  for (const r of counted) if (norm(r.verdict) === 'block') reasons.push(`${r.harness} blocked the change`);
  for (const f of blocking) reasons.push(`${f.harness} found a ${norm(f.severity)} issue: ${String(f.note || 'no detail').slice(0, 160)}`);
  const approvers = new Set(counted.filter(r => norm(r.verdict) === 'approve' && !(r.findings || []).some(f => rank(f.severity) >= rank(rules.blockOn))).map(r => norm(r.harness)));
  if (approvers.size < rules.minReviewers) reasons.push(`Needs approval from ${rules.minReviewers} other harness${rules.minReviewers === 1 ? '' : 'es'}, has ${approvers.size}`);
  return { pass: reasons.length === 0, reasons, approvers: [...approvers], counted: counted.length, ignored: ignored.map(i => ({ harness: i.review.harness || null, why: i.why })) };
}

// Prompt for a reviewer agent. It is told to look for failures, not to agree.
export function adversarialReviewPrompt({ diff, goal = '', authorHarness = 'another agent' }) {
  return `You are reviewing a change written by ${authorHarness}. Your job is to find reasons it should not ship.
Goal of the change: ${goal || 'not stated'}
Check for: wrong behaviour, missing tests, security holes, data loss, secrets, breaking changes and claims the diff does not support.
Reply with JSON only: {"verdict":"approve|changes|block","findings":[{"severity":"low|medium|high|critical","file":"path","note":"what is wrong and why"}]}
Approve only if you would be comfortable shipping it yourself.

Diff:
${String(diff || '').slice(0, 60000)}`;
}

// Reads a reviewer reply into { verdict, findings }. Unreadable replies count as "changes".
export function parseReviewReply(text, { harness, headSha } = {}) {
  const match = String(text || '').match(/\{[\s\S]*\}/);
  try {
    const data = JSON.parse(match ? match[0] : '');
    const verdict = ['approve', 'changes', 'block'].includes(norm(data.verdict)) ? norm(data.verdict) : 'changes';
    const findings = (Array.isArray(data.findings) ? data.findings : []).map(f => ({ severity: rank(f.severity) >= 0 ? norm(f.severity) : 'medium', file: f.file ? String(f.file) : undefined, note: String(f.note || '').slice(0, 500) }));
    return { harness, headSha, verdict, findings };
  } catch {
    return { harness, headSha, verdict: 'changes', findings: [{ severity: 'medium', note: 'Review reply was not valid JSON' }] };
  }
}

export function evaluateCleanMain({ branch, dirty = [], head, remoteHead, mainBranch = 'main' } = {}) {
  const reasons = [];
  if (branch !== mainBranch) reasons.push(`Deploys run from ${mainBranch}, not ${branch || 'a detached head'}`);
  if (dirty.length) reasons.push(`Working tree has ${dirty.length} uncommitted change${dirty.length === 1 ? '' : 's'}`);
  if (!remoteHead) reasons.push(`origin/${mainBranch} could not be read`);
  else if (head !== remoteHead) reasons.push(`HEAD ${String(head).slice(0, 7)} does not match origin/${mainBranch} ${String(remoteHead).slice(0, 7)}`);
  return { ok: reasons.length === 0, reasons };
}

export function collectGitFacts({ cwd = process.cwd(), mainBranch = 'main', run } = {}) {
  const git = run || ((...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim());
  const branch = git('branch', '--show-current');
  const dirty = git('status', '--porcelain', '--untracked-files=all').split('\n').filter(Boolean);
  const head = git('rev-parse', 'HEAD');
  let remoteHead = '';
  try { remoteHead = (git('ls-remote', '--exit-code', 'origin', `refs/heads/${mainBranch}`).split(/\s+/)[0]) || ''; } catch { remoteHead = ''; }
  return { branch, dirty, head, remoteHead, mainBranch };
}

// One decision for merge or deploy: the review gate and, for deploys, the clean-main guard.
export function releaseGate({ review, git, stage = 'deploy' } = {}) {
  const reviewResult = evaluateReviewGate(review);
  const gitResult = stage === 'deploy' ? evaluateCleanMain(git) : { ok: true, reasons: [] };
  return { ok: reviewResult.pass && gitResult.ok, stage, review: reviewResult, git: gitResult, reasons: [...reviewResult.reasons, ...gitResult.reasons] };
}

function selftest() {
  const head = 'abc1234';
  const good = evaluateReviewGate({ author: { harness: 'codex' }, headSha: head, reviews: [{ harness: 'claude', verdict: 'approve', headSha: head, findings: [{ severity: 'low', note: 'naming' }] }] });
  const self = evaluateReviewGate({ author: { harness: 'codex' }, headSha: head, reviews: [{ harness: 'codex', verdict: 'approve', headSha: head }] });
  const blocked = evaluateReviewGate({ author: { harness: 'codex' }, headSha: head, reviews: [{ harness: 'gemini', verdict: 'approve', headSha: head, findings: [{ severity: 'high', note: 'drops data' }] }] });
  const clean = evaluateCleanMain({ branch: 'main', dirty: [], head, remoteHead: head });
  const dirty = evaluateCleanMain({ branch: 'feature', dirty: [' M a.js'], head, remoteHead: 'def' });
  const ok = good.pass && !self.pass && !blocked.pass && clean.ok && !dirty.ok && dirty.reasons.length === 3;
  return { ok, checks: { good: good.pass, selfReviewRejected: !self.pass, highFindingBlocks: !blocked.pass, cleanMain: clean.ok, dirtyBlocked: !dirty.ok } };
}

let isEntrypoint = false;
try { isEntrypoint = Boolean(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { /* imported */ }
if (isEntrypoint) {
  const args = process.argv.slice(2);
  const arg = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  let result;
  if (args.includes('--selftest')) result = selftest();
  else {
    const file = arg('--reviews');
    if (!file) { console.error('Usage: node server/review-gate.js --reviews reviews.json [--repo .] [--skip-git] | --selftest'); process.exit(2); }
    const review = JSON.parse(fs.readFileSync(file, 'utf8'));
    const skipGit = args.includes('--skip-git');
    const git = skipGit ? null : collectGitFacts({ cwd: arg('--repo') || process.cwd() });
    if (!review.headSha && git) review.headSha = git.head;
    result = releaseGate({ review, git, stage: skipGit ? 'merge' : 'deploy' });
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.ok ? 0 : 1;
}
