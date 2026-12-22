import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function checkDeployOrigin({ cwd = process.cwd(), expectedCommit } = {}) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  if (git('branch', '--show-current') !== 'main') {
    throw new Error('Production releases require a checkout on main.');
  }
  if (git('status', '--porcelain', '--untracked-files=all', '--ignore-submodules=none')) {
    throw new Error('Production releases require a clean working tree.');
  }
  const commit = git('rev-parse', 'HEAD');
  const remoteRef = 'refs/heads/main';
  if (git('ls-remote', '--exit-code', 'origin', remoteRef) !== `${commit}\t${remoteRef}`) {
    throw new Error('HEAD must match the published origin/main tip.');
  }
  if (expectedCommit && commit !== expectedCommit) {
    throw new Error('The checkout changed during release.');
  }
  return commit;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Hosted source builds cannot prove the clean, published checkout or run the local release gate.
  if (process.env.VERCEL || process.env.VERCEL_ENV || process.argv.includes('--vercel-build')) {
    console.error('Blocked Vercel source deployment. Use the guarded prebuilt release from clean, pushed main.');
    process.exitCode = 1;
  }
}
