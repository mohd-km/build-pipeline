import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkDeployOrigin } from './guard-deploy-origin.mjs';
import { checkShowcase } from './check-showcase.mjs';

const run = (command, args) => execFileSync(command, args, { stdio: 'inherit' });
const read = (command, args) => execFileSync(command, args, { encoding: 'utf8' }).trim();

const commit = checkDeployOrigin({ expectedCommit: process.env.BUILD_RELEASE_COMMIT });
const origin = read('git', ['remote', 'get-url', 'origin']);
const repo = origin.match(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?$/)?.[1];
if (!repo) throw new Error('Production releases require a GitHub origin.');

const pulls = JSON.parse(read('gh', ['api', `repos/${repo}/commits/${commit}/pulls`]));
const merged = pulls.find(pr => pr.base.ref === 'main' && pr.merged_at && pr.merge_commit_sha === commit);
if (!merged) throw new Error('The published main tip must be the result of a merged pull request.');

const { BUILD_SHOWCASE_PROJECT, BUILD_SHOWCASE_URL, BUILD_SHOWCASE_SCOPE, BUILD_DEPLOY_TRAIL } = process.env;
if (!BUILD_SHOWCASE_PROJECT || !BUILD_SHOWCASE_URL || !path.isAbsolute(BUILD_DEPLOY_TRAIL || '') ||
    path.basename(BUILD_DEPLOY_TRAIL) !== 'deploy-trail.jsonl') {
  throw new Error('Set BUILD_SHOWCASE_PROJECT, BUILD_SHOWCASE_URL and an absolute BUILD_DEPLOY_TRAIL ending in deploy-trail.jsonl.');
}
const live = new URL(BUILD_SHOWCASE_URL);
if (live.protocol !== 'https:' || live.href !== `${live.origin}/`) throw new Error('Use an HTTPS showcase origin.');
const project = JSON.parse(fs.readFileSync(BUILD_SHOWCASE_PROJECT, 'utf8'));
if (!project.projectId || !project.orgId) throw new Error('A linked Vercel project is required.');
const scope = BUILD_SHOWCASE_SCOPE ? ['--scope', BUILD_SHOWCASE_SCOPE] : [];
const api = route => JSON.parse(read('vercel', ['api', route, ...scope]));
const getAlias = () => api(`/v4/aliases/${live.hostname}`);
const baseline = getAlias();
if (baseline.projectId !== project.projectId) throw new Error('The live alias belongs to a different project.');

const entries = fs.readdirSync('showcase');
const record = (stage, deploymentId = '') => {
  const receipt = { timestamp: new Date().toISOString(), repo, branch: 'main', commit, pullRequest: merged.number,
    deploymentId, stage, verified: stage === 'verified' };
  fs.appendFileSync(BUILD_DEPLOY_TRAIL, JSON.stringify(receipt) + '\n', { mode: 0o600, flush: true });
};

fs.mkdirSync(path.dirname(BUILD_DEPLOY_TRAIL), { recursive: true });
record('started');
let deploymentId = '';
let staging;
try {
  run('npm', ['test']);
  run('npm', ['run', 'build']);
  run('npm', ['run', 'test:regression']);

  staging = fs.mkdtempSync(path.join(os.tmpdir(), 'build-showcase-'));
  const vercelDir = path.join(staging, '.vercel');
  const output = path.join(vercelDir, 'output');
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(vercelDir, 'project.json'), JSON.stringify({ projectId: project.projectId, orgId: project.orgId }));
  fs.writeFileSync(path.join(output, 'config.json'), JSON.stringify({ version: 3 }));
  fs.cpSync('showcase', path.join(output, 'static'), { recursive: true });

  checkDeployOrigin({ expectedCommit: commit });
  if (getAlias().deploymentId !== baseline.deploymentId) throw new Error('Production changed during release checks.');
  const url = execFileSync('vercel', ['deploy', '--cwd', staging, '--prebuilt', '--prod', '--yes', ...scope,
    '--meta', `mkmSourceRepo=${repo}`, '--meta', 'mkmSourceBranch=main', '--meta', `mkmSourceSha=${commit}`],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
  const deployment = api(`/v13/deployments/${new URL(url).hostname}`);
  deploymentId = deployment.id;
  record('uploaded', deploymentId);
  if (deployment.readyState !== 'READY' || deployment.target !== 'production' || deployment.projectId !== project.projectId ||
      deployment.meta?.mkmSourceRepo !== repo || deployment.meta?.mkmSourceBranch !== 'main' ||
      deployment.meta?.mkmSourceSha !== commit || getAlias().deploymentId !== deploymentId) {
    throw new Error('Production alias or deployment provenance did not match.');
  }
  await Promise.all(entries.map(async entry => {
    const asset = new URL(entry === 'index.html' ? '/' : entry, live);
    asset.searchParams.set('release', commit);
    const response = await fetch(asset, { signal: AbortSignal.timeout(15000) });
    const body = Buffer.from(await response.arrayBuffer());
    if (!response.ok || !body.equals(fs.readFileSync(path.join('showcase', entry)))) {
      throw new Error(`Production asset mismatch for ${entry} (HTTP ${response.status}).`);
    }
  }));
  await checkShowcase(live.href);
  checkDeployOrigin({ expectedCommit: commit });
  if (getAlias().deploymentId !== deploymentId) throw new Error('Production alias changed during verification.');
  record('verified', deploymentId);
  console.log(`Verified ${live.origin} at main@${commit} (${deploymentId}).`);
} catch (error) {
  record('failed', deploymentId);
  throw error;
} finally {
  if (staging) fs.rmSync(staging, { recursive: true, force: true });
}
