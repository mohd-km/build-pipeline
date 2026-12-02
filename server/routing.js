import { readFile } from 'node:fs/promises';

// A process-wide ledger makes simultaneous jobs respect provider cooldowns.
const cooldowns = new Map();
export async function failover(providers, { now = Date.now, ledger = cooldowns } = {}) {
  const errors = [];
  for (const provider of providers) {
    if ((ledger.get(provider.id) || 0) > now()) { errors.push(`${provider.id}: cooling down`); continue; }
    try { return await provider.run(); } catch (error) {
      errors.push(`${provider.id}: ${error.message}`);
      if (error.status === 429 || /rate.?limit|quota|too many requests/i.test(error.message)) ledger.set(provider.id, now() + (Number.isFinite(error.retryAfterMs) ? error.retryAfterMs : 60000));
    }
  }
  throw new Error(`All providers failed: ${errors.join('; ')}`);
}
export async function dispatchRemote(prompt, { config = process.env.NODES_CONFIG, env = process.env, fetcher = fetch, minFreeBytes = Number(env.NODE_MIN_FREE_MB || 512) * 1024 * 1024 } = {}) {
  const nodes = JSON.parse(await readFile(config, 'utf8'));
  if (!Array.isArray(nodes)) throw new Error('Node configuration must be an array');
  for (const node of nodes) {
    const token = env[node.tokenEnv];
    if (!node.url || !token) continue;
    let health;
    try {
      const response = await fetcher(new URL('/health', node.url), {headers:{authorization:`Bearer ${token}`}, signal:AbortSignal.timeout(5000)});
      if (!response.ok) continue;
      health = await response.json();
    } catch { continue; }
    if (!health.healthy || !Number.isFinite(health.freeBytes) || health.freeBytes < minFreeBytes || !Number.isFinite(health.running) || !Number.isFinite(health.maxConcurrency) || health.running >= health.maxConcurrency) continue;
    // Once dispatched, do not replay elsewhere: the remote may have accepted the job.
    const response = await fetcher(new URL('/run', node.url), {method:'POST', headers:{authorization:`Bearer ${token}`,'content-type':'application/json'}, body:JSON.stringify({prompt}), signal:AbortSignal.timeout(130000)});
    if (!response.ok) throw new Error(`Worker returned HTTP ${response.status}`);
    const data = await response.json();
    if (typeof data.result !== 'string' || !data.result.trim()) throw new Error('Worker returned an empty result');
    return data.result;
  }
  throw new Error('No configured remote node is healthy and has capacity');
}
