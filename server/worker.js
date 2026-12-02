import http from 'node:http';
import os from 'node:os';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { failover } from './routing.js';
import { runProvider } from './engine.js';

export function createWorker({token = process.env.WORKER_TOKEN, maxConcurrency = Number(process.env.WORKER_CONCURRENCY || 1), execute} = {}) {
  if (!token) throw new Error('WORKER_TOKEN is required');
  if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1) throw new Error('Invalid worker concurrency');
  let active = 0;
  const send = (res, status, data) => { res.writeHead(status, {'content-type':'application/json','cache-control':'no-store'}); res.end(JSON.stringify(data)); };
  return http.createServer(async (req,res) => {
    const a=Buffer.from(req.headers.authorization || ''), b=Buffer.from(`Bearer ${token}`);
    if (a.length !== b.length || !timingSafeEqual(a,b)) return send(res,401,{error:'Unauthorized'});
    if (req.method === 'GET' && req.url === '/health') return send(res,200,{healthy:true,freeBytes:os.freemem(),running:active,maxConcurrency});
    if (req.method !== 'POST' || req.url !== '/run') return send(res,404,{error:'Not found'});
    if (active >= maxConcurrency) return send(res,503,{error:'Worker is at capacity'});
    active++;
    try {
      let body=''; for await (const chunk of req) { body += chunk; if (Buffer.byteLength(body)>65536) return send(res,413,{error:'Request too large'}); }
      let job; try { job=JSON.parse(body); } catch { return send(res,400,{error:'Invalid JSON'}); }
      if (typeof job.prompt !== 'string' || !job.prompt.trim()) return send(res,400,{error:'A prompt is required'});
      const result = execute ? await execute(job) : await failover((process.env.PROVIDER_ORDER || process.env.LLM_PROVIDER || 'openai').split(',').map(id=>id.trim()).filter(Boolean).map(id=>({id,run:()=>runProvider(id,job.prompt)})));
      return send(res,200,{result});
    } catch (error) { return send(res,500,{error:error.message}); } finally { active--; }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.loadEnvFile(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  createWorker().listen(Number(process.env.WORKER_PORT || 8787),process.env.WORKER_HOST || '127.0.0.1',()=>console.log('Worker listening'));
}
