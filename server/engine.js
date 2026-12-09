import { runCli } from './cli-runner.js';
import { failover, dispatchRemote } from './routing.js';

export const stages = ['Idea', 'Spec', 'Approved', 'Building', 'Verified'];
export const prompts = {
  spec: 'Turn the idea into a structured project specification. Include problem, users, scope, constraints, acceptance criteria and open questions.',
  architecture: 'Create a practical architecture and a small ordered build plan. Explain dependencies, risks and acceptance criteria.',
  implementation: 'Produce the implementation deliverable for this build step. Include relevant code or concrete instructions and tests. Do not claim to have executed anything.',
  verification: 'Create a verification checklist against the specification. Identify evidence still needed; do not claim tests were run.'
};
export function route(text) { return /architecture|security|complex|migration|verification/i.test(text) || text.length > 500 ? 'think' : 'fast'; }
export function transition(project, target) {
  const from = stages.indexOf(project.stage), to = stages.indexOf(target);
  if (to !== from + 1) throw new Error('Stages must advance one at a time');
  if (target === 'Approved' && !project.plan) throw new Error('Generate and review a plan first');
  if (target === 'Building' && !project.approved) throw new Error('Human approval is required');
  if (target === 'Verified' && !project.verificationReviewed) throw new Error('Review the verification checklist first');
  project.stage = target; project.history.push({stage: target, at: Date.now()});
}
export async function generate(kind, project, options = {}) {
  const prompt = `${prompts[kind]}\n\nProject: ${project.name}\nIdea: ${project.idea}\nSpec: ${project.spec || 'Not yet generated'}\nPlan: ${project.plan || 'Not yet generated'}\nStep: ${options.step || ''}\nComplexity: ${route(project.idea + ' ' + kind)}`;
  if (options.demo) { await new Promise(r => setTimeout(r, 500)); return {spec: `Problem: ${project.idea}\nUsers: People who need a simpler workflow.\nScope: A focused first release with accessible screens and local storage.\nAcceptance: A user can complete the main task and recover from errors.\nOpen questions: Confirm deployment and data retention needs.`, architecture: '1. Build the user interface.\n2. Add the application data layer.\n3. Test the complete user journey.', implementation: `Suggested deliverable for ${options.step}: implement the feature, add input validation, and test the main and error paths. This is a simulation.`, verification: 'Check the main journey, validation, accessibility and persistence. Review actual test evidence before marking verified.'}[kind]; }
  if (kind === 'implementation' && process.env.NODES_CONFIG) return dispatchRemote(prompt);
  return generateWithProvider(prompt);
}

export async function chatReply(text, context, project, { demo, mode = 'auto' } = {}) {
  const depth = mode === 'auto' ? route(text) : mode;
  if (demo) {
    if (context.length) {
      return `Following up on “${context.at(-1).text.slice(0, 80)}”.\n\nPick one outcome to test and write down what would count as success.`;
    }
    return project
      ? `For ${project.name}, describe what should change and who needs it.\n\nPick one check that would show the change works.`
      : 'Start with who needs this and what they should be able to do.\n\nPick one small outcome for the first version.';
  }

  const prompt = [
    'Help plan the new project idea or discuss a proposed change to the selected project.',
    'Reply in one to three short plain-text paragraphs, like a Telegram message. Ask at most one focused question.',
    'Suggest next steps. Do not execute commands, edit files, or claim to have changed the project.',
    depth === 'think' ? 'Think the request through carefully before answering.' : 'Keep the answer brief.',
    project && `Selected project: ${JSON.stringify({ name: project.name, idea: project.idea, stage: project.stage, spec: project.spec?.slice(0, 4000), plan: project.plan?.slice(0, 4000) })}`,
    context.length && `Quoted thread, oldest first: ${JSON.stringify(context)}`,
    `New message: ${JSON.stringify(text)}`
  ].filter(Boolean).join('\n\n');
  return generateWithProvider(prompt, { chat: true });
}

function generateWithProvider(prompt, { chat = false } = {}) {
  const order = (process.env.PROVIDER_ORDER || process.env.LLM_PROVIDER || 'openai').split(',').map(x => x.trim()).filter(Boolean);
  if (!order.length) throw new Error('Configure a coding CLI, an API key or Ollama.');
  return failover(order.map(provider => ({ id: provider, run: () => runProvider(provider, prompt, { chat }) })));
}
export async function runProvider(provider, prompt, { chat = false } = {}) {
  const key = process.env[`${provider.toUpperCase()}_API_KEY`] || (provider === (process.env.LLM_PROVIDER || 'openai') ? process.env.LLM_API_KEY : undefined), model = process.env[`${provider.toUpperCase()}_MODEL`] || process.env.LLM_MODEL;
  if (provider === 'cli') return runCli(prompt);
  if (['claude','codex'].includes(provider)) return runCli(prompt, provider);
  if (provider === 'gemini' && !key) return runCli(prompt, 'gemini');
  if (!['openai','anthropic','gemini','ollama'].includes(provider)) throw new Error('Unknown LLM provider');
  if (provider !== 'ollama' && !key) throw new Error('Set LLM_API_KEY in .env');
  let url, headers={'content-type':'application/json'}, body;
  if (provider === 'openai') {url='https://api.openai.com/v1/chat/completions'; headers.authorization=`Bearer ${key}`; body={model:model||'gpt-4o-mini',messages:[{role:'user',content:prompt}]};}
  if (provider === 'anthropic') {url='https://api.anthropic.com/v1/messages'; headers['x-api-key']=key; headers['anthropic-version']='2023-06-01'; body={model:model||'claude-3-5-haiku-latest',max_tokens:4096,messages:[{role:'user',content:prompt}]};}
  if (provider === 'gemini') {url=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model||'gemini-2.0-flash')}:generateContent`; headers['x-goog-api-key']=key; body={contents:[{parts:[{text:prompt}]}]};}
  if (provider === 'ollama') {url=`${(process.env.LLM_BASE_URL||'http://127.0.0.1:11434').replace(/\/$/,'')}/api/generate`; body={model:model||'llama3.2',prompt,stream:false};}
  const response=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(120000)}); if (!response.ok) { const error = new Error(`Provider returned HTTP ${response.status}`); error.status = response.status; const retry = response.headers.get('retry-after'); if (retry) error.retryAfterMs = /^\d+$/.test(retry) ? Number(retry)*1000 : Math.max(0, Date.parse(retry)-Date.now()); throw error; } const data=await response.json();
  const result=provider==='openai'?data.choices?.[0]?.message?.content:provider==='anthropic'?data.content?.map(x=>x.text||'').join(''):provider==='gemini'?data.candidates?.[0]?.content?.parts?.map(x=>x.text||'').join(''):data.response;
  if (!result) throw new Error('Provider returned an empty response'); return result;
}
