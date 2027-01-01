import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {generate, transition, route, chatReply} from './engine.js';
import {mountChat} from './chat.js';
import {verifyFiles, checkOutputClaims} from './result-gate.js';
import {checkPreTool} from './steward-hook.js';
import { tmpdir } from 'node:os';
import { localFeatures } from './local-features.js';
import { normalizeAutonomy, initialStatus, approveJob, releaseWaiting, AWAITING } from './autonomy.js';
import { createSteerBus, applySteer, runWithSteer, STEERABLE } from './steer.js';
import { createArtifactStore } from './diff-preview.js';
import { releaseGate, collectGitFacts } from './review-gate.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'), demo=process.argv.includes('--demo'), data=path.join(root,'data'), file=path.join(data,'projects.json');
fs.mkdirSync(data,{recursive:true});
export function defaultPolicy() {
  return { autonomy: 'manual', spendCapUsd: 0, approvalGates: ['execute_plan', 'archive', 'reset'], notes: '' };
}
export function normalizePolicy(patch = {}, current = defaultPolicy()) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Policy must be a JSON object');
  const next = { ...defaultPolicy(), ...current };
  next.autonomy = normalizeAutonomy(next.autonomy);
  if (patch.autonomy !== undefined) next.autonomy = normalizeAutonomy(patch.autonomy, null);
  if (patch.spendCapUsd !== undefined) {
    const n = Number(patch.spendCapUsd);
    if (!Number.isFinite(n) || n < 0) throw new Error('spendCapUsd must be a non-negative number');
    next.spendCapUsd = Math.round(n);
  }
  if (patch.approvalGates !== undefined) {
    if (!Array.isArray(patch.approvalGates) || patch.approvalGates.some(g => typeof g !== 'string' || !g.trim())) {
      throw new Error('approvalGates must be an array of non-empty strings');
    }
    next.approvalGates = [...new Set(patch.approvalGates.map(g => g.trim().slice(0, 64)))];
  }
  if (patch.notes !== undefined) {
    if (typeof patch.notes !== 'string' || patch.notes.length > 2000) throw new Error('notes must be a string under 2,000 characters');
    next.notes = patch.notes.trim();
  }
  return next;
}
const sample=(name,idea,stage,ago)=>({id:randomUUID(),name,idea,stage,history:[{stage:'Idea',at:Date.now()-ago},...(stage==='Idea'?[]:[{stage:'Spec',at:Date.now()-ago/2}]),...(stage==='Building'?[{stage:'Approved',at:Date.now()-ago/3},{stage:'Building',at:Date.now()-ago/4}]:[])],spec:stage==='Idea'?'':'A focused application with a clear first-run flow and accessible interface.',plan:stage==='Building'?'Build the interface, add data storage, then verify the user journey.':'',approved:stage==='Building',deliverables:[],policy:defaultPolicy()});
let state=demo?{projects:[sample('Garden notes','Track watering and plant care','Idea',3600000),sample('Reading shelf','Organize books and reading goals','Spec',86400000),sample('Team planner','Coordinate small team projects','Building',172800000)],steps:[]}:(fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{projects:[],steps:[]});
function save(){if(!demo){const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(state,null,2),{mode:0o600});fs.renameSync(tmp,file);}}
if(demo){const live=sample('Recipe box','Save favourite recipes and plan the week','Building',345600000);live.verification='Main journey, validation and saved data checked by a person.';live.verificationReviewed=true;live.stage='Verified';live.history.push({stage:'Verified',at:Date.now()-7200000});live.pinned=true;state.projects.push(live);}
if(demo){const p=state.projects[2];state.steps=[{id:randomUUID(),projectId:p.id,title:'Prepare interface',status:'Completed',createdAt:Date.now()-1800000,output:'Demo deliverable: interface outline.'},{id:randomUUID(),projectId:p.id,title:'Review data model',status:'Failed',createdAt:Date.now()-600000,error:'Simulated failure. Retry to continue.'}];}
// Interrupted jobs are not silently reported as running after a restart.
for(const s of state.steps) if(['Running','Queued'].includes(s.status)){s.status='Failed';s.error='Server stopped before this step finished. Retry it.';} save();
const app=express(); app.disable('x-powered-by'); app.use(express.json({limit:'256kb'}));
app.use('/api',(req,res,next)=>{const origin=req.get('origin'); if(origin && origin !== `${req.protocol}://${req.get('host')}`) return res.status(403).json({error:'Cross-origin requests are not allowed'}); next();});
const local = localFeatures({
  app: 'build', demo, directory: demo ? fs.mkdtempSync(path.join(tmpdir(), 'build-demo-')) : path.join(data, 'local'),
  ideaRows: () => state.projects, verifySubject: ({ subjectId }) => state.projects.some(item => item.id === subjectId),
});
app.use('/api/local', async (req, res) => {
  const url = new URL(req.originalUrl, 'http://localhost');
  try {
    res.set('Cache-Control', 'no-store').json(await local(req, url.pathname, req.body));
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Local data is unavailable.' });
  }
});
app.get('/api/health',(req,res)=>res.json({status:'ok',mode:demo?'demo':'local'}));
app.get('/api/state',(req,res)=>res.json({projects:state.projects,steps:state.steps}));
const project=id=>{const p=state.projects.find(x=>x.id===id);if(!p)throw new Error('Project not found');return p;};
mountChat(app, { state, project, save, reply: (text, context, p, options = {}) => chatReply(text, context, p, { ...options, demo }) });
const step=id=>{const s=state.steps.find(x=>x.id===id);if(!s)throw new Error('Step not found');return s;};
const wrap=fn=>async(req,res)=>{try{res.json(await fn(req));}catch(e){res.status(400).json({error:e.message});}};
app.post('/api/projects',wrap(req=>{const {name,idea,policy}=req.body;if(typeof name!=='string'||typeof idea!=='string'||!name.trim()||!idea.trim()||name.length>120||idea.length>10000)throw new Error('Enter a name and idea');const p={id:randomUUID(),name:name.trim(),idea:idea.trim(),stage:'Idea',history:[{stage:'Idea',at:Date.now()}],spec:'',plan:'',approved:false,deliverables:[],policy:policy?normalizePolicy(policy):defaultPolicy()};state.projects.push(p);save();return p;}));
app.get('/api/projects/:id/policy',wrap(req=>{const p=project(req.params.id);return p.policy||defaultPolicy();}));
app.patch('/api/projects/:id/policy',wrap(req=>{const p=project(req.params.id);p.policy=normalizePolicy(req.body,p.policy||defaultPolicy());p.updatedAt=Date.now();const released=releaseWaiting(p,state.steps);save();if(released.length)pump();return p.policy;}));
app.post('/api/projects/:id/reset',wrap(req=>{const p=project(req.params.id);p.stage='Idea';p.spec='';p.plan='';p.verification='';p.verificationReviewed=false;p.approved=false;p.deliverables=[];p.history=[{stage:'Idea',at:Date.now()}];p.updatedAt=Date.now();state.steps=state.steps.filter(s=>s.projectId!==p.id);save();return p;}));
app.post('/api/projects/:id/generate',wrap(async req=>{const p=project(req.params.id),kind=req.body.kind;if(!['spec','architecture','verification'].includes(kind))throw new Error('Unknown prompt');if(kind==='spec'&&p.stage!=='Idea'||kind==='architecture'&&p.stage!=='Spec'||kind==='verification'&&p.stage!=='Building')throw new Error('This action is unavailable at the current stage');const result=await generate(kind,p,{demo});if(kind==='spec'){p.spec=result;transition(p,'Spec');}if(kind==='architecture')p.plan=result;if(kind==='verification'){p.verification=result;p.verificationReviewed=false;}save();return p;}));
app.post('/api/projects/:id/advance',wrap(req=>{const p=project(req.params.id),target=req.body.stage;if(target==='Approved'){if(p.stage!=='Spec'||!p.plan)throw new Error('Generate a plan first');p.approved=true;}if(target==='Verified'){if(p.stage!=='Building'||!p.verification)throw new Error('Generate a verification checklist first');if(state.steps.some(s=>s.projectId===p.id&&s.status!=='Completed'&&(!s.deletedAt||Date.now()-s.deletedAt<8000)))throw new Error('Finish or remove outstanding steps first');p.verificationReviewed=true;}transition(p,target);save();return p;}));
app.post('/api/projects/:id/pin',wrap(req=>{const p=project(req.params.id);p.pinned=req.body?.pinned===undefined?!p.pinned:Boolean(req.body.pinned);p.updatedAt=Date.now();save();return p;}));
app.post('/api/projects/:id/archive',wrap(req=>{const p=project(req.params.id);p.archived=req.body?.archived===undefined?!p.archived:Boolean(req.body.archived);if(p.archived)p.pinned=false;p.updatedAt=Date.now();save();return p;}));
let active=0; const maxParallel=3;
const steerBus=createSteerBus();
const artifacts=createArtifactStore(state);
const artifactKey=s=>`step:${s.title.trim().toLowerCase()}`;
function ensureArtifact(s){if(s.output&&!artifacts.history(s.projectId,artifactKey(s)).length)artifacts.record({projectId:s.projectId,key:artifactKey(s),content:s.output,stepId:s.id});}
function pump(){while(active<maxParallel){const s=state.steps.find(x=>x.status==='Queued');if(!s)break;active++;s.status='Running';save();(async()=>{try{const p=project(s.projectId);const run=await runWithSteer(s.id,notes=>generate('implementation',p,{demo,step:notes.length?applySteer(s.title,notes):s.title}),{bus:steerBus});s.output=run.output;if(run.notes.length)s.steer=run.notes.map(n=>({text:n.text,at:n.at}));s.status='Completed';artifacts.record({projectId:p.id,key:artifactKey(s),content:s.output,stepId:s.id});const existing=p.deliverables.find(d=>d.stepId===s.id);if(existing)existing.content=s.output;else p.deliverables.push({stepId:s.id,title:s.title,content:s.output});}catch(e){s.status='Failed';s.error=e.message;}finally{active--;save();pump();}})();}}
app.post('/api/projects/:id/steps',wrap(req=>{const p=project(req.params.id);if(p.stage!=='Building'||!p.approved)throw new Error('Approve the plan and start building first');const titles=req.body.titles;if(!Array.isArray(titles)||!titles.length||titles.length>10||titles.some(t=>typeof t!=='string'||!t.trim()||t.length>200))throw new Error('Provide one to ten step titles');const added=titles.map(title=>({id:randomUUID(),projectId:p.id,title:title.trim(),status:initialStatus(p,{}),createdAt:Date.now(),complexity:route(title)}));state.steps.push(...added);save();pump();return added;}));
app.post('/api/steps/:id/retry',wrap(req=>{const s=step(req.params.id);if(s.status!=='Failed')throw new Error('Only failed steps can be retried');s.status='Queued';delete s.error;save();pump();return s;}));
app.post('/api/steps/:id/delete',wrap(req=>{const s=step(req.params.id);if(!['Failed','Completed',AWAITING].includes(s.status))throw new Error('Only failed, completed or waiting steps can be removed');s.deletedAt=Date.now();save();return s;}));
app.post('/api/steps/:id/undo',wrap(req=>{const s=step(req.params.id);if(!s.deletedAt||Date.now()-s.deletedAt>8000)throw new Error('Undo window has expired');delete s.deletedAt;save();return s;}));
app.post('/api/steps/:id/approve',wrap(req=>{const s=step(req.params.id);const p=project(s.projectId);if(p.archived)throw new Error('Project is archived');approveJob(s);save();pump();return s;}));
app.post('/api/steps/:id/steer',wrap(req=>{const s=step(req.params.id);if(!STEERABLE.has(s.status))throw new Error('Only waiting, queued or running steps can be steered');const entry=steerBus.steer(s.id,req.body?.text);return {step:s.id,status:s.status,pending:steerBus.pending(s.id).length,entry};}));
app.get('/api/steps/:id/diff',wrap(req=>{const s=step(req.params.id);ensureArtifact(s);const preview=artifacts.diff(s.projectId,artifactKey(s));preview.files.forEach(f=>{f.path=s.title;});return preview;}));
app.post('/api/steps/:id/revert',wrap(req=>{const s=step(req.params.id);ensureArtifact(s);const result=artifacts.revert(s.projectId,artifactKey(s));const p=project(s.projectId);s.output=result.artifact.content;const d=p.deliverables.find(x=>x.stepId===s.id);if(d){d.content=result.artifact.content;d.revertedTo=result.to;}p.updatedAt=Date.now();save();return {step:s.id,from:result.from,to:result.to,emptied:result.emptied,content:result.artifact.content};}));
app.post('/api/projects/:id/release-check',wrap(req=>{const p=project(req.params.id);const {review,stage='deploy',repoPath}=req.body||{};if(!review||typeof review!=='object')throw new Error('Provide review details');if(!['merge','deploy'].includes(stage))throw new Error('stage must be merge or deploy');let git=null;if(stage==='deploy'){if(typeof repoPath!=='string'||!path.isAbsolute(repoPath))throw new Error('Provide the absolute repoPath to check before a deploy');git=collectGitFacts({cwd:repoPath});if(!review.headSha)review.headSha=git.head;}const result=releaseGate({review,git,stage});p.lastReleaseCheck={ok:result.ok,stage,at:Date.now(),reasons:result.reasons};save();return result;}));
app.post('/api/gates/result',wrap(req=>{const {files,text}=req.body||{};if(Array.isArray(files))return verifyFiles(files,{root});if(typeof text==='string')return checkOutputClaims(text,{root});throw new Error('Provide a files array or text string');}));
app.post('/api/gates/pre-tool',wrap(req=>{const command=req.body?.command;if(typeof command!=='string'||!command.trim())throw new Error('Provide a shell command string');return checkPreTool({command});}));
app.use(express.static(path.join(root,'dist'),{index:'index.html'}));
let isEntrypoint=false;
try{isEntrypoint=Boolean(process.argv[1])&&fs.realpathSync(process.argv[1])===fs.realpathSync(fileURLToPath(import.meta.url));}catch{}
if(isEntrypoint){app.listen(Number(process.env.PORT)||3000,'127.0.0.1',()=>console.log(`Cockpit ${demo?'demo':'local'}: http://127.0.0.1:${Number(process.env.PORT)||3000}`));}
export {app};
