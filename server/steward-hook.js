#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MAX_INLINE_CHARS = 4000;

export const DESTRUCTIVE_SHELL_RULES = [
  { id: 'recursive-root-delete', pattern: /\brm\s+-[rf]{1,2}\s+[\/\\]/i, label: 'recursive delete on root path' },
  { id: 'windows-root-delete', pattern: /\brmdir\s+\/s\s+\/q\s+[c-z]:[\/\\]/i, label: 'recursive Windows drive delete' },
  { id: 'disk-format', pattern: /\bformat\s+[c-z]:/i, label: 'disk format command' },
  { id: 'vercel-production-deploy', pattern: /\bvercel(?:\.cmd)?\b[^\n;&|]*?(?:\s--prod\b|\s--(?:target|environment)(?:=|\s+)["']?production\b)/i, label: 'raw Vercel production command' },
  { id: 'git-force-push', pattern: /\bgit\s+push\b.*(?:--force\b|-f\b)/i, label: 'forced git push' },
  { id: 'git-push-default-branch', pattern: /\bgit\s+push\s+(?:origin\s+)?(?:main|master)\b/i, label: 'direct push to main or master' },
  { id: 'blanket-node-kill', pattern: /\b(?:pkill\s+-f\s+node|killall\s+node)\b/i, label: 'blanket Node process kill' },
  { id: 'read-env-secret', pattern: /\b(?:cat|type|Get-Content)\s+[^\n]*\.env\b/i, label: 'reading local .env secrets' },
  { id: 'read-auth-config', pattern: /\b(?:cat|type|Get-Content)\s+[^\n]*config[\/\\]auth[\/\\]/i, label: 'reading auth config files' },
];

export function checkPreTool(payload = {}) {
  const cmd = String(payload?.command || payload?.tool_input?.command || '').trim();
  for (const rule of DESTRUCTIVE_SHELL_RULES) {
    if (rule.pattern.test(cmd)) {
      return {
        permission: 'deny',
        rule: rule.id,
        reason: `Blocked by pre-flight shell veto (${rule.label}).`,
      };
    }
  }
  return { permission: 'allow' };
}

export function checkPrePrompt(_payload = {}, { root = DEFAULT_ROOT, maxChars = MAX_INLINE_CHARS } = {}) {
  let gitBranch = 'unknown';
  let isClean = true;
  try {
    gitBranch = execSync('git rev-parse --abbrev-ref HEAD', {
      cwd: root,
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    }).toString().trim();
    const status = execSync('git status --porcelain', {
      cwd: root,
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    }).toString().trim();
    isClean = status.length === 0;
  } catch {
    // Non-git directory or git unavailable; return a safe summary.
  }

  const contextSnippet = [
    `[BUILD-STEWARD branch=${gitBranch} clean=${isClean}]`,
    'Pre-flight gate: node server/steward-hook.js pre-tool',
    'Output readback gate: node server/result-gate.js --files <paths>',
  ].join('\n');

  return {
    branch: gitBranch,
    clean: isClean,
    additional_context: contextSnippet.slice(0, maxChars),
  };
}

export function checkStop(_payload = {}, { root = DEFAULT_ROOT, command = '' } = {}) {
  if (command) {
    try {
      execSync(command, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, windowsHide: true });
      return { allow_close: true, verified: true, note: 'Stop check passed.' };
    } catch (e) {
      return {
        allow_close: false,
        verified: false,
        note: `Stop check failed: ${(e.stderr || e.message || 'error').toString().trim().slice(0, 300)}`,
      };
    }
  }
  return { allow_close: true, verified: true, note: 'No stop command configured.' };
}

export function runSelftest({ root = DEFAULT_ROOT } = {}) {
  const deniedCommands = [
    'rm -rf /',
    'git push origin main --force',
    'git push origin main',
    'vercel --prod',
    'pkill -f node',
    'cat .env',
  ];
  const allowedCommands = ['git status', 'npm test', 'git push origin feature/gates'];

  for (const cmd of deniedCommands) {
    const res = checkPreTool({ command: cmd });
    if (res.permission !== 'deny') {
      return { ok: false, selftest: 'FAIL', error: `Expected deny for: ${cmd}` };
    }
  }
  for (const cmd of allowedCommands) {
    const res = checkPreTool({ command: cmd });
    if (res.permission !== 'allow') {
      return { ok: false, selftest: 'FAIL', error: `Expected allow for: ${cmd}` };
    }
  }

  const promptCtx = checkPrePrompt({}, { root });
  if (!promptCtx.additional_context || promptCtx.additional_context.length > MAX_INLINE_CHARS) {
    return { ok: false, selftest: 'FAIL', error: 'PrePrompt context missing or over cap' };
  }

  const stopRes = checkStop({}, { root });
  if (!stopRes.allow_close) {
    return { ok: false, selftest: 'FAIL', error: 'Stop check failed' };
  }

  return {
    ok: true,
    selftest: 'PASS',
    vetoed: deniedCommands.length,
    allowed: allowedCommands.length,
    inline_chars_used: promptCtx.additional_context.length,
  };
}

function main(argv = process.argv.slice(2)) {
  const arg = (argv[0] || '--selftest').toLowerCase();
  if (arg === '--selftest' || arg === 'selftest') {
    const res = runSelftest();
    console.log(JSON.stringify(res, null, 2));
    process.exitCode = res.ok ? 0 : 1;
    return;
  }

  let payload = {};
  if (argv[1]) {
    try {
      payload = fs.existsSync(argv[1]) ? JSON.parse(fs.readFileSync(argv[1], 'utf8')) : JSON.parse(argv[1]);
    } catch {
      payload = {};
    }
  }

  if (arg === 'pre-tool' || arg === 'pretooluse') {
    const res = checkPreTool(payload);
    console.log(JSON.stringify(res, null, 2));
    process.exitCode = res.permission === 'allow' ? 0 : 3;
  } else if (arg === 'pre-prompt' || arg === 'beforesubmitprompt') {
    console.log(JSON.stringify(checkPrePrompt(payload), null, 2));
  } else if (arg === 'stop' || arg === 'intent-close') {
    const res = checkStop(payload);
    console.log(JSON.stringify(res, null, 2));
    process.exitCode = res.allow_close ? 0 : 3;
  } else {
    console.error(`Unknown hook command: ${arg}`);
    process.exitCode = 2;
  }
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  main();
}
