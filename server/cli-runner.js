import { spawn } from 'node:child_process';

// Only named adapters are allowed. The prompt travels over stdin, never through a shell.
export function runCli(prompt, cli = process.env.LLM_CLI) {
  const args = { claude: ['-p'], codex: ['exec', '--skip-git-repo-check', '-'], gemini: [], agy: ['-p'] };
  if (!Object.hasOwn(args, cli)) throw new Error('Set LLM_CLI to claude, codex, gemini, or agy');
  return new Promise((resolve, reject) => {
    const child = spawn(cli, args[cli], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let out = '', err = '', timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, 120000);
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => { out += chunk; if (out.length > 2000000) child.kill(); });
    child.stderr.on('data', chunk => { err = (err + chunk).slice(-2000); });
    child.stdin.on('error', () => {});
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => { clearTimeout(timer); if (timedOut) return reject(new Error('CLI timed out')); if (code !== 0) return reject(new Error(`CLI failed (${code}): ${err.slice(0, 500)}`)); if (!out.trim()) return reject(new Error('CLI returned an empty response')); resolve(out.trim()); });
    child.stdin.end(prompt);
  });
}
