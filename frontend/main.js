import { callbackControl, hubButton, ideaButton } from './workspace-ui.js';
import './style.css';
import './input-engine.css';
import { mountInputEngine } from './input-engine.js';
import { statusFilters, sortOptions, projectStatus, updatedAt, filterProjects, nameFromIdea } from './project-filters.js';

const app = document.querySelector('#app');
let state = { projects: [], steps: [] };
let view = 'Projects'; // 'Projects' | 'Queue'
let selected = null;
let statusFilter = '';
let searchQuery = '';
let sortBy = 'latest';
let showArchived = false;
let openMenuId = null;
let newModalOpen = false;
let pendingPrompt = '';
let notice = '';
let busy = false;
const collapsed = new Set();
const groups = ['Waiting', 'Running', 'Queued', 'Failed'];

const ICONS = {
  plus: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
  dots: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  moon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>',
  sun: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
  pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>',
  open: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>',
  spec: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
  archive: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="5" rx="2"/><path d="M4 9v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9"/><path d="M10 13h4"/></svg>',
  project: '<svg class="tag-project-ico" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>'
};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const relative = t => {
  const m = Math.max(0, Math.floor((Date.now() - t) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} hr ago` : `${Math.floor(m / 1440)} days ago`;
};

async function api(url, body, options = {}) {
  const { method, signal } = options;
  const r = await fetch(url, {
    method: method || (body ? 'POST' : 'GET'),
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    signal: signal || AbortSignal.timeout(120000)
  });
  const d = await r.json();
  if (!r.ok) throw Error(d.error || 'Request failed');
  return d;
}

function confirmModal({ title, message, confirmLabel = 'Confirm', danger = false, onConfirm }) {
  const existing = document.getElementById('build-confirm-dialog');
  if (existing) existing.remove();
  const dialog = document.createElement('dialog');
  dialog.id = 'build-confirm-dialog';
  dialog.className = 'confirm-dialog';
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `
    <div class="confirm-dialog-head">
      <h3>${esc(title)}</h3>
      <button type="button" class="new-close-btn" data-cancel aria-label="Close">&times;</button>
    </div>
    <p class="confirm-dialog-body">${esc(message)}</p>
    <div class="confirm-dialog-actions">
      <button type="button" class="ghost-btn" data-cancel>Cancel</button>
      <button type="button" class="${danger ? 'confirm-danger-btn' : 'confirm-ok-btn'}" data-confirm>${esc(confirmLabel)}</button>
    </div>
  `;
  dialog.querySelectorAll('[data-cancel]').forEach(btn => btn.addEventListener('click', () => dialog.close()));
  dialog.querySelector('[data-confirm]').addEventListener('click', async () => {
    dialog.close();
    await onConfirm();
  });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

async function refresh() {
  try {
    state = await api('/api/state');
    render();
  } catch {
    notice = 'Cannot reach the local server. Your saved work is safe.';
    render();
  }
}

const button = (text, action, extra = '') => `<button type="button" data-action="${action}" ${busy ? 'disabled' : ''} ${extra}>${text}</button>`;

function renderPopoverMenu(p) {
  const canSpec = p.stage === 'Idea';
  return `<div class="card-popover-menu" role="menu">
    <button type="button" class="menu-item" data-action="pin" data-id="${p.id}" role="menuitem"><span class="mi-ico">${ICONS.pin}</span><span>${p.pinned ? 'Unpin project' : 'Pin project'}</span></button>
    <button type="button" class="menu-item" data-action="select" data-id="${p.id}" role="menuitem"><span class="mi-ico">${ICONS.open}</span><span>Open project</span></button>
    ${canSpec ? `<button type="button" class="menu-item" data-action="quick-spec" data-id="${p.id}" role="menuitem"><span class="mi-ico">${ICONS.spec}</span><span>Draft spec</span></button>` : ''}
    <button type="button" class="menu-item menu-item-danger" data-action="archive" data-id="${p.id}" role="menuitem"><span class="mi-ico">${ICONS.archive}</span><span>${p.archived ? 'Unarchive' : 'Archive'}</span></button>
  </div>`;
}

function card(p) {
  const status = projectStatus(p);
  const menuOpen = openMenuId === p.id;
  return `<article class="project" data-id="${p.id}">
    <div class="project-top">
      <div class="project-badges">
        <span class="status-pill" data-status="${status}">${status}</span>
        ${p.pinned ? '<span class="status-pill pin-tag" data-status="pinned">pinned</span>' : ''}
      </div>
      <div class="menu-anchor">
        <button type="button" class="card-dots" data-action="card-menu" data-id="${p.id}" aria-label="Project options for ${esc(p.name)}" aria-expanded="${menuOpen}">${ICONS.dots}</button>
        ${menuOpen ? renderPopoverMenu(p) : ''}
      </div>
    </div>
    <button type="button" class="project-body" data-action="select" data-id="${p.id}">
      <strong>${esc(p.name)}</strong>
      <span class="project-idea">${esc(p.idea)}</span>
      <small>Updated ${relative(updatedAt(p))}</small>
    </button>
  </article>`;
}

function renderProjectsView() {
  const visible = filterProjects(state.projects, {
    status: statusFilter,
    query: searchQuery,
    sort: sortBy,
    showArchived
  });
  const archivedCount = state.projects.filter(p => p.archived).length;
  const sortHtml = sortOptions.map(([value, label]) => `<option value="${value}" ${sortBy === value ? 'selected' : ''}>${label}</option>`).join('');
  const pillsHtml = statusFilters.map(key => {
    const label = key || 'all';
    const active = statusFilter === key;
    return `<button type="button" class="project-status-filter ${active ? 'active' : ''}" data-action="filter-status" data-status="${key}" aria-pressed="${active}">${label}</button>`;
  }).join('');

  return `<section class="projects-section">
    <div class="projects-head">
      <div class="projects-title-wrap">
        <h1>Projects</h1>
        <span class="count-badge" aria-label="${visible.length} shown">${visible.length}</span>
      </div>
      <div class="project-actions"><span id="project-ideas"></span><button type="button" class="add-project-btn" data-action="open-new" aria-label="New project" title="New project">${ICONS.plus}</button></div>
    </div>
    <div class="projects-toolbar">
      <label class="search-wrap" aria-label="Search projects">
        <span class="search-ico">${ICONS.search}</span>
        <input id="project-search" type="search" value="${esc(searchQuery)}" placeholder="Search projects..." autocomplete="off">
      </label>
      <select id="project-sort" class="project-sort-trigger" aria-label="Sort projects">${sortHtml}</select>
    </div>
    <div class="project-status-filters" role="group" aria-label="Filter by status">${pillsHtml}</div>
    ${showArchived ? '<div class="archived-banner"><span>Showing archived projects</span><button type="button" class="link-btn" data-action="toggle-archived">Back to active</button></div>' : ''}
    ${visible.length
      ? `<div class="grid">${visible.map(card).join('')}</div>`
      : `<div class="empty-panel"><p class="muted">${statusFilter === 'draft' ? 'No draft projects right now. Tap + to start one.' : 'No matching projects in this view.'}</p></div>`}
    ${!showArchived && archivedCount ? `<div class="archived-foot"><button type="button" class="link-btn" data-action="toggle-archived">Show archived (${archivedCount})</button></div>` : ''}
  </section>`;
}

function detail(p) {
  const status = projectStatus(p);
  const actions = p.stage === 'Idea'
    ? button('Generate specification', 'generate', 'data-kind="spec"')
    : p.stage === 'Spec'
      ? (p.plan ? button('Approve plan', 'advance', 'data-stage="Approved"') : button('Create build plan', 'generate', 'data-kind="architecture"'))
      : p.stage === 'Approved'
        ? button('Start building', 'advance', 'data-stage="Building"')
        : p.stage === 'Building'
          ? `${button('Generate verification checklist', 'generate', 'data-kind="verification"')} ${p.verification ? button('Mark verified after review', 'advance', 'data-stage="Verified"') : ''}`
          : '';
  return `<button type="button" class="back" data-action="back">&larr; Projects</button>
    <div class="detail">
      <div class="detail-head">
        <div class="project-badges">
          <span class="status-pill" data-status="${status}">${status}</span>
          ${p.pinned ? '<span class="status-pill pin-tag" data-status="pinned">pinned</span>' : ''}
          <span class="stage-pill">${esc(p.stage)}</span>
        </div>
        <div class="detail-tools">
          <button type="button" class="ghost-btn" data-action="pin" data-id="${p.id}">${p.pinned ? 'Unpin' : 'Pin'}</button>
          <button type="button" class="ghost-btn danger-ghost" data-action="reset-project" data-id="${p.id}">Reset</button>
          <button type="button" class="ghost-btn danger-ghost" data-action="archive" data-id="${p.id}">${p.archived ? 'Unarchive' : 'Archive'}</button>
        </div>
      </div>
      <h2>${esc(p.name)}</h2>
      <p>${esc(p.idea)}</p>
      <div data-input-engine="project"></div>
      <div class="actions">${actions}</div>
      ${p.stage === 'Building' ? `<form id="steps"><label for="titles">Build steps <small>One per line; up to ten run with three at a time.</small></label><textarea id="titles" required placeholder="Build the interface&#10;Add data storage"></textarea><button type="submit" ${busy ? 'disabled' : ''}>Queue steps</button></form>` : ''}
      ${p.spec ? `<section><h3>Specification</h3><pre>${esc(p.spec)}</pre></section>` : ''}
      ${p.plan ? `<section><h3>Build plan</h3><pre>${esc(p.plan)}</pre><small>Approval is a human decision. Review this plan before approving.</small></section>` : ''}
      ${p.verification ? `<section><h3>Verification checklist</h3><pre>${esc(p.verification)}</pre><small>Confirm the evidence yourself before marking verified.</small></section>` : ''}
      <section><h3>Deliverables</h3>${p.deliverables.length ? p.deliverables.map(d => `<details><summary>${esc(d.title)}</summary><pre>${esc(d.content)}</pre></details>`).join('') : '<p class="muted">Completed step output will appear here.</p>'}</section>
      <section>
        <details class="blackboard-panel">
          <summary><strong>Project blackboard &amp; policy (optional JSON)</strong></summary>
          <p class="muted" style="margin:6px 0 8px;font-size:13px">Optional per-project constraints, execution policy, and decisions JSON.</p>
          <textarea id="blackboard-json" class="blackboard-textarea" rows="8" aria-label="Project blackboard JSON">${esc(JSON.stringify(p.blackboard || { schemaVersion: 1, goal: p.idea, constraints: [], policy: { requireHumanApproval: true, allowShellCommands: false, maxParallelSteps: 3, allowedPaths: [] }, decisions: [], artifacts: [] }, null, 2))}</textarea>
          <div class="actions" style="margin-top:8px">
            <button type="button" data-action="save-blackboard" data-id="${p.id}">Save blackboard</button>
          </div>
        </details>
      </section>
      <section><h3>Stage history</h3><div class="history">${p.history.map(h => `<span>${esc(h.stage)} <small>${relative(h.at)}</small></span>`).join('')}</div></section>
    </div>`;
}

function renderQueueView() {
  const allCollapsed = collapsed.size === groups.length;
  const bulkControl = `<div class="hub-toolbar">
    <button type="button" class="back" data-action="go-projects">&larr; Projects</button>
    <button type="button" data-action="toggle-groups" aria-controls="hub-groups">${allCollapsed ? 'Expand all' : 'Collapse all'}</button>
  </div>`;
  return bulkControl + '<div id="hub-groups">' + groups.map(group => {
    const rows = group === 'Waiting'
      ? state.projects.filter(p => p.stage === 'Spec' && p.plan)
      : state.steps.filter(s => s.status === group && (!s.deletedAt || Date.now() - s.deletedAt < 8000));
    return `<section class="group">
      <div class="grouphead">
        <h2>${group} <span>${rows.length}</span></h2>
        <div class="headtools">
          <details class="info"><summary aria-label="About ${group}">i</summary><p>${group === 'Waiting' ? 'Plans waiting for a human review.' : 'Build steps in this state.'}</p></details>
          <button type="button" class="menu" data-action="collapse" data-group="${group}" aria-label="Toggle ${group}" aria-expanded="${!collapsed.has(group)}">&ctdot;</button>
        </div>
      </div>
      ${collapsed.has(group) ? '' : rows.length ? rows.map(x => {
        if (group === 'Waiting') {
          return `<div class="step"><div><strong>${esc(x.name)}</strong><p>Plan ready for your review</p></div><button type="button" data-action="review" data-id="${x.id}">Review</button></div>`;
        }
        const proj = state.projects.find(p => p.id === x.projectId);
        const projPill = proj
          ? `<button type="button" class="tag-project" data-action="select" data-id="${proj.id}" title="Open project: ${esc(proj.name)}">${ICONS.project}<span>${esc(proj.name)}</span></button>`
          : `<span class="tag-project tag-project-static">${ICONS.project}<span>Project</span></span>`;
        const lanePill = x.complexity ? `<span class="tag-lane">${esc(x.complexity)}</span>` : '';
        return `<div class="step">
          <div>
            <strong>${esc(x.title)}</strong>
            <div class="step-meta">${lanePill}${projPill}<span class="step-time">${relative(x.createdAt)}</span></div>
            ${x.error ? `<p class="error">${esc(x.error)}</p>` : ''}
            ${x.deletedAt ? '<p>Removed. Undo available for 8 seconds.</p>' : ''}
          </div>
          <div class="actions">
            ${x.deletedAt
              ? button('Undo', 'undo', `data-id="${x.id}"`)
              : `${proj ? button('Ask', 'ask-step', `data-id="${proj.id}" data-title="${esc(x.title)}"`) : ''}${group === 'Failed' ? button('Retry', 'retry', `data-id="${x.id}"`) : ''}${group === 'Failed' ? button('Delete', 'delete', `data-id="${x.id}"`) : ''}`}
          </div>
        </div>`;
      }).join('') : '<p class="muted empty">Nothing here yet.</p>'}
    </section>`;
  }).join('') + '</div>';
}

function renderNewProjectModal() {
  if (!newModalOpen) return '';
  return `<div class="new-modal-backdrop" id="new-modal-backdrop" role="presentation">
    <div class="new-modal" role="dialog" aria-modal="true" aria-labelledby="new-modal-title">
      <div class="new-modal-head">
        <h2 id="new-modal-title">New project</h2>
        <div class="new-modal-acts">
          <span id="modal-ideas"></span>
          <button type="button" class="new-brainstorm-btn" data-action="modal-brainstorm" aria-label="Brainstorm in full screen" title="Brainstorm in full screen">Brainstorm</button>
          <button type="button" class="new-close-btn" data-action="close-new" aria-label="Close" title="Close">&times;</button>
        </div>
      </div>
      <div data-input-engine="new"></div>
    </div>
  </div>`;
}

let activeEngine;
let modalEngine;

function mountEngineFor(slot, scopeKey, options) {
  const existing = scopeKey === 'new' ? modalEngine : activeEngine;
  if (existing && existing.key === scopeKey) {
    slot.replaceWith(existing.host);
    return existing;
  }
  const instance = mountInputEngine(slot, options);
  const record = { key: scopeKey, host: slot, api: instance };
  if (scopeKey === 'new') modalEngine = record;
  else activeEngine = record;
  return record;
}

async function createDraftSpec(text, { messages = [] } = {}) {
  const ideaText = text || messages.filter(m => m.role === 'user').at(-1)?.text || '';
  if (!ideaText.trim()) throw new Error('Describe your idea before drafting a spec.');
  const created = await api('/api/projects', { name: nameFromIdea(ideaText), idea: ideaText.trim() });
  await api(`/api/projects/${created.id}/generate`, { kind: 'spec' });
  newModalOpen = false;
  modalEngine = undefined;
  selected = created.id;
  view = 'Projects';
  await refresh();
}

function render() {
  if (activeEngine?.host.querySelector('dialog[open]') || modalEngine?.host.querySelector('dialog[open]')) return;
  const dark = document.documentElement.classList.contains('dark');
  const p = state.projects.find(x => x.id === selected);
  const activeStepCount = state.steps.filter(s => ['Running', 'Queued', 'Failed'].includes(s.status) && !s.deletedAt).length;
  const searchFocused = document.activeElement?.id === 'project-search';
  const searchPos = searchFocused ? document.activeElement.selectionStart : null;

  app.innerHTML = `<header>
      <div class="shell top">
        <button type="button" class="brand-btn" data-action="go-projects">
          <span class="brandmark">B</span>
          <strong>Software Build Pipeline</strong>
        </button>
        <div class="top-tools">
          <span id="workspace-tools"></span>
          <button type="button" class="queue-pill ${view === 'Queue' ? 'active' : ''}" data-action="toggle-queue">Queue${activeStepCount ? ` <span>${activeStepCount}</span>` : ''}</button>
          <button type="button" class="theme" data-action="theme" aria-label="Toggle color theme">${dark ? ICONS.sun : ICONS.moon}</button>
        </div>
      </div>
    </header>
    <main class="shell">
      ${notice ? `<div class="notice" role="status">${esc(notice)}</div>` : ''}
      ${busy ? '<div class="notice" role="status">Working...</div>' : ''}
      ${view === 'Queue' ? renderQueueView() : (p ? detail(p) : renderProjectsView())}
    </main>
    ${renderNewProjectModal()}
    <footer class="shell">Standalone local workspace · CLI agent or API key</footer>`;

  const openProjectDraft = text => {
    newModalOpen = true;
    render();
    modalEngine?.api.setText(text);
  };
  app.querySelector('#project-ideas')?.append(ideaButton(openProjectDraft));
  app.querySelector('#modal-ideas')?.append(ideaButton(text => modalEngine?.api.setText(text)));
  app.querySelector('#workspace-tools').append(hubButton('build', openProjectDraft), callbackControl('projects'));
  if (searchFocused) {
    const input = document.querySelector('#project-search');
    if (input) {
      input.focus();
      if (searchPos !== null) input.setSelectionRange(searchPos, searchPos);
    }
  }

  const projectSlot = app.querySelector('[data-input-engine="project"]');
  if (projectSlot && p) {
    const projectId = p.id;
    const query = `?projectId=${encodeURIComponent(projectId)}`;
    const mounted = mountEngineFor(projectSlot, `build:project:${projectId}`, {
      title: 'Update Project',
      scope: `build:project:${projectId}`,
      tools: [callbackControl('project', projectId)],
      placeholder: 'Describe a change, attach files, or ask the agent...',
      load: () => api(`/api/chat${query}`),
      send: (text, replyTo, opts = {}) => api('/api/chat', { projectId, text, replyTo, attachments: opts.attachments, mode: opts.mode, node: opts.node }, { signal: opts.signal }),
      stop: () => api('/api/chat/stop', { projectId }),
      retry: id => api('/api/chat/retry', { projectId, id }),
      edit: (id, text) => api('/api/chat/edit', { projectId, id, text }),
      clear: () => api('/api/chat/clear', { projectId })
    });
    if (pendingPrompt) {
      mounted.api.setText(pendingPrompt);
      pendingPrompt = '';
    }
  } else {
    activeEngine = undefined;
  }

  const modalSlot = app.querySelector('[data-input-engine="new"]');
  if (modalSlot && newModalOpen) {
    mountEngineFor(modalSlot, 'new', {
      title: 'New Project',
      scope: 'build:new',
      tools: [callbackControl('new')],
      showTitle: false,
      placeholder: 'Send a message to discuss your idea, or draft a spec when you are ready...',
      load: () => api('/api/chat'),
      send: (text, replyTo, opts = {}) => api('/api/chat', { text, replyTo, attachments: opts.attachments, mode: opts.mode, node: opts.node }, { signal: opts.signal }),
      stop: () => api('/api/chat/stop', {}),
      retry: id => api('/api/chat/retry', { id }),
      edit: (id, text) => api('/api/chat/edit', { id, text }),
      clear: () => api('/api/chat/clear', {}),
      actions: [{ label: 'Draft spec', run: createDraftSpec }]
    });
  } else if (!newModalOpen) {
    modalEngine = undefined;
  }
}

app.addEventListener('input', e => {
  if (e.target.id === 'project-search') {
    searchQuery = e.target.value;
    render();
  }
});

app.addEventListener('change', e => {
  if (e.target.id === 'project-sort') {
    sortBy = e.target.value;
    render();
  }
});

app.addEventListener('submit', async e => {
  if (e.target.id !== 'steps') return;
  e.preventDefault();
  if (busy) return;
  busy = true;
  notice = '';
  render();
  try {
    await api(`/api/projects/${selected}/steps`, {
      titles: document.querySelector('#titles').value.split('\n').map(x => x.trim()).filter(Boolean)
    });
    view = 'Queue';
    selected = null;
    await refresh();
  } catch (err) {
    notice = err.message;
  } finally {
    busy = false;
    render();
  }
});

app.addEventListener('click', async e => {
  if (e.target.id === 'new-modal-backdrop') {
    newModalOpen = false;
    render();
    return;
  }
  const b = e.target.closest('button[data-action]');
  if (!b) {
    if (openMenuId && !e.target.closest('.menu-anchor')) {
      openMenuId = null;
      render();
    }
    return;
  }
  const a = b.dataset.action;

  if (a === 'theme') {
    document.documentElement.classList.toggle('dark');
    localStorage.setItem('theme', document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    render();
    return;
  }
  if (a === 'go-projects') {
    view = 'Projects';
    selected = null;
    openMenuId = null;
    render();
    return;
  }
  if (a === 'toggle-queue') {
    view = view === 'Queue' ? 'Projects' : 'Queue';
    selected = null;
    openMenuId = null;
    render();
    return;
  }
  if (a === 'open-new') {
    newModalOpen = true;
    openMenuId = null;
    render();
    modalEngine?.api?.focus();
    return;
  }
  if (a === 'close-new') {
    newModalOpen = false;
    render();
    return;
  }
  if (a === 'modal-brainstorm') {
    modalEngine?.api?.openHistory();
    return;
  }
  if (a === 'filter-status') {
    statusFilter = b.dataset.status || '';
    openMenuId = null;
    render();
    return;
  }
  if (a === 'toggle-archived') {
    showArchived = !showArchived;
    openMenuId = null;
    render();
    return;
  }
  if (a === 'card-menu') {
    e.stopPropagation();
    openMenuId = openMenuId === b.dataset.id ? null : b.dataset.id;
    render();
    return;
  }
  if (a === 'toggle-groups') {
    if (collapsed.size === groups.length) collapsed.clear();
    else groups.forEach(group => collapsed.add(group));
    render();
    app.querySelector('[data-action="toggle-groups"]')?.focus();
    return;
  }
  if (a === 'collapse') {
    collapsed.has(b.dataset.group) ? collapsed.delete(b.dataset.group) : collapsed.add(b.dataset.group);
    render();
    return;
  }
  if (a === 'ask-step') {
    selected = b.dataset.id;
    view = 'Projects';
    pendingPrompt = `Regarding "${b.dataset.title || 'this step'}": `;
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }
  if (a === 'select' || a === 'review') {
    selected = b.dataset.id;
    view = 'Projects';
    openMenuId = null;
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }
  if (a === 'back') {
    selected = null;
    render();
    return;
  }

  if (a === 'save-blackboard') {
    const raw = document.querySelector('#blackboard-json')?.value || '';
    try {
      const parsed = JSON.parse(raw);
      await api(`/api/projects/${b.dataset.id}/blackboard`, parsed, { method: 'PUT' });
      notice = 'Blackboard policy saved.';
      await refresh();
    } catch (err) {
      notice = err.message || 'Invalid blackboard JSON.';
      render();
    }
    return;
  }

  const runAction = async () => {
    if (busy) return;
    busy = true;
    notice = '';
    openMenuId = null;
    render();
    try {
      if (a === 'pin') await api(`/api/projects/${b.dataset.id}/pin`, {});
      if (a === 'archive') {
        await api(`/api/projects/${b.dataset.id}/archive`, {});
        if (selected === b.dataset.id) selected = null;
      }
      if (a === 'reset-project') {
        await api(`/api/projects/${b.dataset.id}/reset`, {});
      }
      if (a === 'quick-spec') {
        await api(`/api/projects/${b.dataset.id}/generate`, { kind: 'spec' });
        selected = b.dataset.id;
      }
      if (a === 'generate') await api(`/api/projects/${selected}/generate`, { kind: b.dataset.kind });
      if (a === 'advance') await api(`/api/projects/${selected}/advance`, { stage: b.dataset.stage });
      if (['retry', 'delete', 'undo'].includes(a)) await api(`/api/steps/${b.dataset.id}/${a}`, {});
      await refresh();
    } catch (err) {
      notice = err.message;
    } finally {
      busy = false;
      render();
    }
  };

  if (a === 'archive') {
    const target = state.projects.find(x => x.id === b.dataset.id);
    confirmModal({
      title: target?.archived ? 'Unarchive project?' : 'Archive project?',
      message: target?.archived
        ? `Restore "${target.name}" back to the active Projects view?`
        : `Move "${target?.name || 'this project'}" to Archived? You can restore it later.`,
      confirmLabel: target?.archived ? 'Unarchive' : 'Archive',
      danger: !target?.archived,
      onConfirm: runAction,
    });
    return;
  }
  if (a === 'reset-project') {
    const target = state.projects.find(x => x.id === b.dataset.id);
    confirmModal({
      title: 'Reset project to Idea?',
      message: `Reset "${target?.name || 'this project'}" back to Idea? This clears its spec, build plan, deliverables, and queued steps.`,
      confirmLabel: 'Reset project',
      danger: true,
      onConfirm: runAction,
    });
    return;
  }
  if (a === 'advance' && ['Approved', 'Building', 'Verified'].includes(b.dataset.stage)) {
    const labels = {
      Approved: ['Approve build plan?', 'Approve this build plan and unlock implementation?', 'Approve plan'],
      Building: ['Execute build plan?', 'Start building this project? Queued steps will execute under the project policy.', 'Start building'],
      Verified: ['Mark project verified?', 'Confirm you reviewed the verification checklist and mark this project live?', 'Mark verified'],
    };
    const [title, message, confirmLabel] = labels[b.dataset.stage];
    confirmModal({ title, message, confirmLabel, onConfirm: runAction });
    return;
  }

  await runAction();
});

window.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (openMenuId) { openMenuId = null; render(); }
    else if (newModalOpen && !modalEngine?.host.querySelector('dialog[open]')) { newModalOpen = false; render(); }
  }
});

if (localStorage.getItem('theme') === 'dark') document.documentElement.classList.add('dark');
window.addEventListener('error', () => { notice = 'Something went wrong. Refresh the page to try again.'; render(); });
window.addEventListener('unhandledrejection', () => { notice = 'The request did not finish. Please try again.'; render(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
render();
refresh();
setInterval(() => {
  if (!busy && !newModalOpen && !openMenuId && !app.contains(document.activeElement)) refresh();
}, 4000);
