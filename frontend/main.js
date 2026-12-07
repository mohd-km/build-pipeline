import './style.css';
import './input-engine.css';
import { mountInputEngine } from './input-engine.js';
import { enableTabSwipe } from './tab-swipe.js';

const app=document.querySelector('#app'); let state={projects:[],steps:[]}, tab='Projects', selected=null, pendingPrompt='', notice='', busy=false; const collapsed=new Set();
const PROJECT_ICON='<svg class="tag-project-ico" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const relative=t=>{const m=Math.max(0,Math.floor((Date.now()-t)/60000));return m<1?'just now':m<60?`${m} min ago`:m<1440?`${Math.floor(m/60)} hr ago`:`${Math.floor(m/1440)} days ago`;};
async function api(url,body){const r=await fetch(url,{method:body?'POST':'GET',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(120000)});const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed');return d;}
async function refresh(){try{state=await api('/api/state');render();}catch(e){notice='Cannot reach the local server. Your saved work is safe.';render();}}
const button=(text,action,extra='')=>`<button data-action="${action}" ${busy?'disabled':''} ${extra}>${text}</button>`;
function card(p){return `<button class="project" data-action="select" data-id="${p.id}"><span class="eyebrow">${esc(p.stage)}</span><strong>${esc(p.name)}</strong><span>${esc(p.idea)}</span><small>Updated ${relative(p.history.at(-1).at)} →</small></button>`;}
function detail(p){const actions=p.stage==='Idea'?button('Generate specification','generate','data-kind="spec"'):p.stage==='Spec'?(p.plan?button('Approve plan','advance','data-stage="Approved"'):button('Create build plan','generate','data-kind="architecture"')):p.stage==='Approved'?button('Start building','advance','data-stage="Building"'):p.stage==='Building'?`${button('Generate verification checklist','generate','data-kind="verification"')} ${p.verification?button('Mark verified after review','advance','data-stage="Verified"'):''}`:'';return `<button class="back" data-action="back">← All projects</button><div class="detail"><span class="eyebrow">${esc(p.stage)}</span><h2>${esc(p.name)}</h2><p>${esc(p.idea)}</p><div data-input-engine></div><div class="actions">${actions}</div>${p.stage==='Building'?`<form id="steps"><label for="titles">Build steps <small>One per line; up to ten run with three at a time.</small></label><textarea id="titles" required placeholder="Build the interface&#10;Add data storage"></textarea><button ${busy?'disabled':''}>Queue steps</button></form>`:''}${p.spec?`<section><h3>Specification</h3><pre>${esc(p.spec)}</pre></section>`:''}${p.plan?`<section><h3>Build plan</h3><pre>${esc(p.plan)}</pre><small>Approval is a human decision. Review this plan before approving.</small></section>`:''}${p.verification?`<section><h3>Verification checklist</h3><pre>${esc(p.verification)}</pre><small>Confirm the evidence yourself before marking verified.</small></section>`:''}<section><h3>Deliverables</h3>${p.deliverables.length?p.deliverables.map(d=>`<details><summary>${esc(d.title)}</summary><pre>${esc(d.content)}</pre></details>`):'<p class="muted">Completed step output will appear here.</p>'}</section><section><h3>Stage history</h3><div class="history">${p.history.map(h=>`<span>${esc(h.stage)} <small>${relative(h.at)}</small></span>`).join('')}</div></section></div>`;}
const tabs = ['Projects', 'Hub'];
const groups = ['Approvals', 'Running', 'Queued', 'Failed', 'Completed'];
function selectTab(next) {
  tab = next;
  selected = null;
  render();
}
function hub() {
  const allCollapsed = collapsed.size === groups.length;
  const bulkControl = `<div class="hub-toolbar"><button type="button" data-action="toggle-groups" aria-controls="hub-groups">${allCollapsed ? 'Expand all' : 'Collapse all'}</button></div>`;
  return bulkControl + '<div id="hub-groups">' + groups.map(group=>{let rows=group==='Approvals'?state.projects.filter(p=>p.stage==='Spec'&&p.plan):state.steps.filter(s=>s.status===group&&(!s.deletedAt||Date.now()-s.deletedAt<8000));return `<section class="group"><div class="grouphead"><h2>${group} <span>${rows.length}</span></h2><div class="headtools"><details class="info"><summary aria-label="About ${group}">i</summary><p>${group==='Approvals'?'Plans waiting for a human review.':'Build steps in this state.'}</p></details><button class="menu" data-action="collapse" data-group="${group}" aria-label="Toggle ${group}" aria-expanded="${!collapsed.has(group)}">⋯</button></div></div>${collapsed.has(group)?'':rows.length?rows.map(x=>{if(group==='Approvals')return `<div class="step"><div><strong>${esc(x.name)}</strong><p>Plan ready for your review</p></div><button data-action="review" data-id="${x.id}">Review</button></div>`;const proj=state.projects.find(p=>p.id===x.projectId);const projPill=proj?`<button type="button" class="tag-project" data-action="select" data-id="${proj.id}" title="Open project: ${esc(proj.name)}">${PROJECT_ICON}<span>${esc(proj.name)}</span></button>`:`<span class="tag-project tag-project-static">${PROJECT_ICON}<span>Project</span></span>`;const lanePill=x.complexity?`<span class="tag-lane">${esc(x.complexity)}</span>`:'';return `<div class="step"><div><strong>${esc(x.title)}</strong><div class="step-meta">${lanePill}${projPill}<span class="step-time">${relative(x.createdAt)}</span></div>${x.error?`<p class="error">${esc(x.error)}</p>`:''}${x.deletedAt?'<p>Removed. Undo available for 8 seconds.</p>':''}</div><div class="actions">${x.deletedAt?button('Undo','undo',`data-id="${x.id}"`):`${proj?button('Ask','ask-step',`data-id="${proj.id}" data-title="${esc(x.title)}"`):''}${group==='Failed'?button('Retry','retry',`data-id="${x.id}"`):''}${['Failed','Completed'].includes(group)?button('Delete','delete',`data-id="${x.id}"`):''}`}</div></div>`;}).join(''):'<p class="muted empty">Nothing here yet.</p>'}</section>`;}).join('') + '</div>';
}
let activeEngine;
function render(){if (activeEngine?.host.querySelector('dialog[open]')) return;const p=state.projects.find(x=>x.id===selected);app.innerHTML=`<header><div class="shell top"><div><span class="brandmark">A</span><strong>Software Build Pipeline</strong></div><button class="theme" data-action="theme" aria-label="Toggle color theme">◐</button></div></header><main class="shell"><div class="intro"><div><span class="eyebrow">YOUR BUILD WORKSPACE</span><h1>${tab==='Projects'?'Ideas, made actionable.':'The work at a glance.'}</h1><p>${tab==='Projects'?'Shape the idea. Review the plan. Build with intention.':'Review decisions and follow every build step.'}</p></div></div><nav aria-label="Main navigation">${tabs.map(t=>`<button data-action="tab" data-tab="${t}" class="${tab===t?'active':''}" ${tab===t?'aria-current="page"':''}>${t}</button>`).join('')}</nav>${notice?`<div class="notice" role="status">${esc(notice)}</div>`:''}${busy?'<div class="notice" role="status">Working…</div>':''}${tab==='Projects'?(p?detail(p):`<div class="sectionhead"><div><h2>Projects</h2><p>From first thought to verified work.</p></div></div><form id="create" class="create"><label for="name">Project name</label><input id="name" maxlength="120" required placeholder="e.g. Reading shelf"><label for="idea">The idea</label><textarea id="idea" maxlength="10000" required placeholder="What would you like to build?"></textarea><button ${busy?'disabled':''}>Add project</button></form><div data-input-engine></div><div class="grid">${state.projects.map(card).join('')}</div>`):hub()}</main><footer class="shell">Made for thoughtful building · Runs locally</footer>`;
  const slot = app.querySelector('[data-input-engine]');
  if (!slot) {
    activeEngine = undefined;
    return;
  }
  const projectId = p?.id;
  if (activeEngine && activeEngine.projectId === projectId) {
    slot.replaceWith(activeEngine.host);
  } else {
    activeEngine = { projectId, host: slot };
    const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
    mountInputEngine(slot, {
      title: p ? 'Update Project' : 'New Project',
      placeholder: p ? 'What would you like to change?' : 'What would you like to build?',
      load: () => api(`/api/chat${query}`),
      send: (text, replyTo) => api('/api/chat', { projectId, text, replyTo }),
      clear: () => api('/api/chat/clear', { projectId })
    });
  }
  if (pendingPrompt) {
    const input = activeEngine.host.querySelector('textarea');
    if (input) {
      input.value = pendingPrompt;
      input.focus();
    }
    pendingPrompt = '';
  }
}
app.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;busy=true;notice='';try{if(e.target.id==='create'){const p=await api('/api/projects',{name:document.querySelector('#name').value,idea:document.querySelector('#idea').value});selected=p.id;}else if(e.target.id==='steps'){await api(`/api/projects/${selected}/steps`,{titles:document.querySelector('#titles').value.split('\n').map(x=>x.trim()).filter(Boolean)});tab='Hub';selected=null;}await refresh();}catch(err){notice=err.message;}finally{busy=false;render();}});
app.addEventListener('click',async e=>{const b=e.target.closest('button[data-action]');if(!b)return;const a=b.dataset.action;if(a==='toggle-groups'){
  if (collapsed.size === groups.length) collapsed.clear();
  else groups.forEach(group => collapsed.add(group));
  render();
  app.querySelector('[data-action="toggle-groups"]')?.focus();
  return;
}if(a==='collapse'){collapsed.has(b.dataset.group)?collapsed.delete(b.dataset.group):collapsed.add(b.dataset.group);return render();}if(a==='theme'){document.documentElement.classList.toggle('dark');localStorage.setItem('theme',document.documentElement.classList.contains('dark')?'dark':'light');return;}if(a==='tab'){selectTab(b.dataset.tab);return;}if(a==='ask-step'){selected=b.dataset.id;tab='Projects';pendingPrompt=`Regarding "${b.dataset.title || 'this step'}": `;render();window.scrollTo({top:0,behavior:'instant'});return;}if(a==='select'||a==='review'){selected=b.dataset.id;tab='Projects';render();window.scrollTo({top:0,behavior:'instant'});return;}if(a==='back'){selected=null;return render();}if(busy)return;busy=true;notice='';render();try{if(a==='generate')await api(`/api/projects/${selected}/generate`,{kind:b.dataset.kind});if(a==='advance')await api(`/api/projects/${selected}/advance`,{stage:b.dataset.stage});if(['retry','delete','undo'].includes(a))await api(`/api/steps/${b.dataset.id}/${a}`,{});await refresh();}catch(err){notice=err.message;}finally{busy=false;render();}});
enableTabSwipe(app, tabs, () => tab, selectTab);
if(localStorage.getItem('theme')==='dark')document.documentElement.classList.add('dark');window.addEventListener('error',()=>{notice='Something went wrong. Refresh the page to try again.';render();});window.addEventListener('unhandledrejection',()=>{notice='The request did not finish. Please try again.';render();});if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});render();refresh();setInterval(()=>{if(!busy && !app.contains(document.activeElement))refresh();},2000);
