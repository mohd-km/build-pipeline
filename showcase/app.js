import { openIdeas } from "./recommendations.js";
(() => {
  'use strict';

  const STAGES = ['Idea', 'Spec', 'Approve', 'Building', 'Verified'];
  const STATUS_FILTERS = ['', 'live', 'building', 'draft', 'pinned'];
  const SORT_OPTIONS = [
    ['latest', 'latest updated'],
    ['name', 'name a-z']
  ];

  const ICONS = {
    plus: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    search: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    dots: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
    bulb: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2h6c0-.8.4-1.5 1-2A7 7 0 0 0 12 2Z"/></svg>',
    history: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg>',
    pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>',
    open: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>',
    spec: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
    archive: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="5" rx="2"/><path d="M4 9v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9"/><path d="M10 13h4"/></svg>',
    delivered: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m1 8 3 3 7-7 M8 11l7-7"/></svg>',
    failed: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3v6 M8 12.5v.1"/></svg>'
  };

  const INITIAL_PROJECTS = [
    {
      id: 'proj-assets',
      title: 'Static Asset Integrity Checker',
      stack: 'Vanilla JS + Node',
      stageIndex: 4, // Verified -> live
      pinned: true,
      archived: false,
      updatedAt: Date.now() - 1800000,
      summary: 'Pre-deploy CLI that checks HTML/CSS/JS bundles for broken relative paths, missing icons, and overflow rules.',
      spec: {
        files: 'bin/check-assets.js, lib/svg-audit.js',
        boundary: 'Zero network calls; inspects local dist folder only',
        tests: '11 regression checks passed in 0.4s'
      },
      checklist: [
        { text: 'Verify every <img src> resolves to a local file', done: true },
        { text: 'Confirm all SVG icons declare explicit viewBox', done: true },
        { text: 'Check zero horizontal overflow CSS guardrails', done: true }
      ]
    },
    {
      id: 'proj-invoice',
      title: 'Invoice OCR and Ledger Matcher',
      stack: 'Node + SQLite',
      stageIndex: 2, // Approve -> building
      pinned: false,
      archived: false,
      updatedAt: Date.now() - 3600000,
      summary: 'Extract vendor totals from PDF receipts and match them against monthly CSV bank exports.',
      spec: {
        files: 'src/ocr.js, src/matcher.js, test/matcher.test.js',
        boundary: 'Local folder input only, no external accounting API writes',
        tests: '14 unit cases covering tax rounding and duplicate receipt hashes'
      },
      checklist: [
        { text: 'PDF text + table parser handles multi-page invoices', done: true },
        { text: 'Fuzzy date window (+/- 3 days) matches settlement lag', done: true },
        { text: 'Human approval gate before writing reconciled CSV', done: true },
        { text: 'Verify zero uncategorized rows on sample Q3 batch', done: false }
      ]
    },
    {
      id: 'proj-calendar',
      title: 'Local Calendar Conflict Resolver',
      stack: 'Python CLI',
      stageIndex: 1, // Spec -> draft
      pinned: false,
      archived: false,
      updatedAt: Date.now() - 7200000,
      summary: 'Detect overlapping holds across personal and work ICS feeds and propose clean 15-minute buffers.',
      spec: {
        files: 'cli.py, tz_convert.py, tests/test_overlap.py',
        boundary: 'Read-only ICS parse; outputs proposed slots to stdout',
        tests: '9 timezone and DST boundary tests'
      },
      checklist: [
        { text: 'Normalize all recurring events to Asia/Kolkata', done: true },
        { text: 'Flag back-to-back calls with zero travel buffer', done: true },
        { text: 'Add dry-run summary table before calendar writes', done: false }
      ]
    },
    {
      id: 'proj-markdown',
      title: 'Markdown Link Rot Scanner',
      stack: 'Node CLI',
      stageIndex: 0, // Idea -> draft
      pinned: false,
      archived: false,
      updatedAt: Date.now() - 900000,
      summary: 'Scan local docs folders for dead relative links and missing image references before publishing.',
      spec: {
        files: 'src/scan.js, test/scan.test.js',
        boundary: 'Read-only filesystem walk; zero writes',
        tests: '6 link-resolution edge cases'
      },
      checklist: [
        { text: 'Ignore fenced code blocks when extracting links', done: false },
        { text: 'Report line numbers for every broken target', done: false }
      ]
    }
  ];

  const INITIAL_HUB_STEPS = [
    {
      id: 'step-1',
      project: 'Static Asset Integrity Checker',
      title: 'Run SVG viewBox & link audit suite',
      status: 'Running',
      progress: 68,
      detail: '11/14 checks passed • local runner',
      error: ''
    },
    {
      id: 'step-2',
      project: 'Local Calendar Conflict Resolver',
      title: 'Generate DST edge-case test fixtures',
      status: 'Queued',
      progress: 0,
      detail: 'Waiting in queue • position #1',
      error: ''
    },
    {
      id: 'step-3',
      project: 'Invoice OCR and Ledger Matcher',
      title: 'Parse scanned PDF table columns',
      status: 'Failed',
      progress: 40,
      detail: 'Stopped 3m ago • exit code 1',
      error: 'Test suite failed on multi-currency decimal comma format (EUR 1.240,50).'
    },
    {
      id: 'step-4',
      project: 'Static Asset Integrity Checker',
      title: 'Verify immutable cache headers in vercel.json',
      status: 'Completed',
      progress: 100,
      detail: 'Finished in 4.2s • verified',
      error: '',
      undoExpiresAt: null
    }
  ];

  const SHELL_VETO_RULES = [
    { id: 'vercel-production-deploy', pattern: /\bvercel(?:\.cmd)?\b[^\n;&|]*?(?:\s--prod\b|\s--(?:target|environment)(?:=|\s+)["']?production\b)/i, label: 'raw Vercel production command' },
    { id: 'recursive-root-delete', pattern: /\brm\s+-[rf]{1,2}\s+[\/\\]/i, label: 'recursive delete on root path' },
    { id: 'git-force-push', pattern: /\bgit\s+push\b.*(?:--force\b|-f\b)/i, label: 'forced git push' },
    { id: 'git-push-default-branch', pattern: /\bgit\s+push\s+(?:origin\s+)?(?:main|master)\b/i, label: 'direct push to main or master' },
    { id: 'blanket-node-kill', pattern: /\b(?:pkill\s+-f\s+node|killall\s+node)\b/i, label: 'blanket Node process kill' },
    { id: 'read-env-secret', pattern: /\b(?:cat|type|Get-Content)\s+[^\n]*\.env\b/i, label: 'reading local .env secrets' }
  ];

  function evaluateShellVeto(command) {
    for (const rule of SHELL_VETO_RULES) {
      if (rule.pattern.test(command)) {
        return { permission: 'deny', rule: rule.id, command, message: `Blocked (${rule.id}): ${rule.label}.` };
      }
    }
    return { permission: 'allow', rule: 'clean', command, message: 'Allowed: command passed all pre-flight shell vetoes.' };
  }

  const READBACK_SCENARIOS = {
    valid: {
      ok: true,
      label: 'Valid deliverable check',
      summary: 'PASS (exit 0): verified src/matcher.js and test/matcher.test.js exist, are non-empty, and pass node --check.'
    },
    missing: {
      ok: false,
      label: 'Missing ghost file check',
      summary: 'BLOCKED (exit 3): src/missing-report.js is missing on disk. Completion claim rejected.'
    }
  };

  function projectStatus(proj) {
    if (proj.stageIndex >= 4) return 'live';
    if (proj.stageIndex >= 2) return 'building';
    return 'draft';
  }

  function filterProjects(list, { status, query, sort, showArchived }) {
    const q = query.trim().toLowerCase();
    const out = list.filter((p) => {
      if (Boolean(p.archived) !== Boolean(showArchived)) return false;
      const st = projectStatus(p);
      if (status === 'draft') {
        if (st !== 'draft') return false;
      } else {
        if (st === 'draft') return false;
        if (status === 'pinned' && !p.pinned) return false;
        if (status && status !== 'pinned' && status !== st) return false;
      }
      return !q || `${p.title} ${p.summary} ${p.stack}`.toLowerCase().includes(q);
    });
    out.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      if (sort === 'name') return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      return b.updatedAt - a.updatedAt;
    });
    return out;
  }

  function makeThread(initial = []) {
    return { messages: initial, draft: '', mode: 'auto', node: 'auto', attachments: [], quoteId: null, editId: null, pending: false };
  }

  const state = {
    activeTab: 'projects',
    selectedProjectId: 'proj-assets',
    statusFilter: '',
    searchQuery: '',
    sortBy: 'latest',
    showArchived: false,
    openMenuId: null,
    newModalOpen: false,
    historyScope: null, // null | 'new' | projectId
    projects: structuredClone(INITIAL_PROJECTS),
    hubSteps: [{ id: 'demo-review', title: 'Review the seed library plan', status: 'Waiting', project: 'Seed Library', detail: 'Ready for review' }, ...structuredClone(INITIAL_HUB_STEPS)],
    threads: {
      new: makeThread([
        { id: 'm-new-1', role: 'assistant', text: 'Describe the tool you want to build, attach notes if helpful, or tap Draft spec when you are ready.', status: 'delivered', time: '09:40' }
      ]),
      'proj-assets': makeThread([
        { id: 'm-a1', role: 'user', text: 'Add a check for transparent PNG corners on favicons.', status: 'delivered', time: '09:32' },
        { id: 'm-a2', role: 'assistant', replyTo: 'm-a1', text: 'Good call. I can add a 4-corner alpha check in lib/svg-audit.js and cover it with two fixture PNGs.', status: 'delivered', time: '09:32' }
      ])
    },
    flashMsg: '',
    lastVeto: evaluateShellVeto('git push origin main --force'),
    lastReadback: READBACK_SCENARIOS.valid
  };

  function getThread(scope) {
    if (!state.threads[scope]) state.threads[scope] = makeThread();
    return state.threads[scope];
  }

  const appBody = document.getElementById('builds-app-body');
  const desktopProjCount = document.getElementById('desktop-proj-count');
  const mobileProjCount = document.getElementById('mobile-proj-count');
  const desktopHubCount = document.getElementById('desktop-hub-count');
  const mobileHubCount = document.getElementById('mobile-hub-count');
  const metaPill = document.getElementById('app-meta-pill');

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function nowTime() {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function simulatedReply(text, mode, attachments, quoteMsg) {
    const fileNote = attachments.length ? ` Noted attached file${attachments.length > 1 ? 's' : ''}: ${attachments.join(', ')}.` : '';
    const quoteNote = quoteMsg ? `Continuing from "${quoteMsg.text.slice(0, 60)}": ` : '';
    const depthNote = mode === 'think'
      ? 'I will map edge cases, data boundaries, and tests first before touching implementation.'
      : mode === 'fast'
        ? 'Keeping the first pass small and direct so you can test it in minutes.'
        : 'Starting with a tight 3-file scope and a clear verification checklist.';
    return `${quoteNote}${depthNote}${fileNote} Next step: tap Draft spec or approve the plan when ready.`;
  }

  function updateHeaderCounts() {
    const activeNonDraft = state.projects.filter((p) => !p.archived && projectStatus(p) !== 'draft').length;
    desktopProjCount.textContent = String(activeNonDraft);
    mobileProjCount.textContent = String(activeNonDraft);
    desktopHubCount.textContent = String(state.hubSteps.length);
    mobileHubCount.textContent = String(state.hubSteps.length);

    const awaitingCount = state.projects.filter((p) => !p.archived && STAGES[p.stageIndex] === 'Approve').length;
    metaPill.textContent = awaitingCount > 0 ? `${awaitingCount} awaiting approval` : 'All gates clear';

    document.querySelectorAll('[data-tab]').forEach((btn) => {
      const isMatch = btn.getAttribute('data-tab') === state.activeTab;
      btn.classList.toggle('is-active', isMatch);
      if (btn.hasAttribute('aria-selected')) {
        btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
      }
    });
  }

  function renderMessageBubble(msg, scope, byId) {
    const isUser = msg.role === 'user';
    const parent = msg.replyTo ? byId.get(msg.replyTo) : null;
    const filesHtml = msg.attachments?.length
      ? `<div class="sc-chips">${msg.attachments.map((n) => `<span class="sc-chip">${escapeHtml(n)}</span>`).join('')}</div>`
      : '';
    const tickHtml = isUser
      ? `<span class="sc-tick" data-delivery="${msg.status || 'delivered'}" title="${msg.status === 'failed' ? 'Not delivered' : 'Delivered'}">${msg.status === 'failed' ? ICONS.failed : ICONS.delivered}</span>`
      : '';
    return `<article class="sc-msg ${isUser ? 'is-user' : ''}">
      ${parent && isUser ? `<blockquote class="sc-msg-quote">${escapeHtml(parent.text.slice(0, 120))}</blockquote>` : ''}
      <p>${escapeHtml(msg.text)}</p>
      ${filesHtml}
      <div class="sc-msg-meta">
        <button type="button" data-msg-reply="${escapeHtml(msg.id)}" data-scope="${escapeHtml(scope)}">Reply</button>
        ${isUser ? `<button type="button" data-msg-edit="${escapeHtml(msg.id)}" data-scope="${escapeHtml(scope)}">Edit</button>` : ''}
        ${msg.status === 'failed' ? `<button type="button" class="is-retry" data-msg-retry="${escapeHtml(msg.id)}" data-scope="${escapeHtml(scope)}">Retry</button>` : ''}
        <span>${escapeHtml(msg.time || 'now')}</span>
        ${msg.edited ? '<span>edited</span>' : ''}
        ${tickHtml}
      </div>
    </article>`;
  }

  function renderComposerHtml(scope, { showTitle = true, title = 'Update Project', placeholder = 'Ask the agent or describe a change...', showDraftSpec = false, fullStream = false }) {
    const thread = getThread(scope);
    const byId = new Map(thread.messages.map((m) => [m.id, m]));
    const shown = fullStream ? thread.messages : thread.messages.slice(-2);
    const quoteMsg = thread.quoteId ? byId.get(thread.quoteId) : null;
    const editMsg = thread.editId ? byId.get(thread.editId) : null;

    const quoteBar = editMsg
      ? `<div class="sc-quote-bar"><span>Editing: ${escapeHtml(editMsg.text.slice(0, 80))}</span><button type="button" data-clear-quote="${escapeHtml(scope)}" aria-label="Cancel edit">&times;</button></div>`
      : quoteMsg
        ? `<div class="sc-quote-bar"><span>Replying to: ${escapeHtml(quoteMsg.text.slice(0, 80))}</span><button type="button" data-clear-quote="${escapeHtml(scope)}" aria-label="Clear quote">&times;</button></div>`
        : '';

    const chipsHtml = thread.attachments.length
      ? `<div class="sc-chips">${thread.attachments.map((name, i) => `<span class="sc-chip">${escapeHtml(name)}<button type="button" data-rm-attach="${i}" data-scope="${escapeHtml(scope)}" aria-label="Remove ${escapeHtml(name)}">&times;</button></span>`).join('')}</div>`
      : '';

    return `<div class="sc-composer" data-composer-scope="${escapeHtml(scope)}">
      ${!fullStream ? `<div class="sc-composer-bar">
        ${showTitle ? `<span class="sc-composer-title">${escapeHtml(title)}</span>` : '<span></span>'}
        <button type="button" class="sc-history-btn" data-open-history="${escapeHtml(scope)}">${ICONS.history}<span>History (${thread.messages.length})</span></button>
      </div>` : ''}
      ${shown.length ? `<div class="sc-stream ${fullStream ? 'sc-history-stream' : ''}">${shown.map((m) => renderMessageBubble(m, scope, byId)).join('')}</div>` : ''}
      ${quoteBar}
      ${chipsHtml}
      <form data-composer-form="${escapeHtml(scope)}">
        <textarea class="sc-textarea" data-composer-input="${escapeHtml(scope)}" rows="3" placeholder="${escapeHtml(placeholder)}">${escapeHtml(thread.draft)}</textarea>
        <div class="sc-tools">
          <button type="button" class="sc-attach-btn" data-attach-sample="${escapeHtml(scope)}" aria-label="Attach sample file" title="Attach sample file">${ICONS.plus}</button>
          <select class="sc-mode-select" data-mode-select="${escapeHtml(scope)}" aria-label="Option A mode">
            <option value="auto" ${thread.mode === 'auto' ? 'selected' : ''}>Auto</option>
            <option value="fast" ${thread.mode === 'fast' ? 'selected' : ''}>Fast</option>
            <option value="think" ${thread.mode === 'think' ? 'selected' : ''}>Think</option>
          </select>
          <select class="sc-mode-select" data-node-select="${escapeHtml(scope)}" aria-label="Option A compute node">
            <option value="auto" ${(thread.node || 'auto') === 'auto' ? 'selected' : ''}>Node: Auto</option>
            <option value="cloud" ${thread.node === 'cloud' ? 'selected' : ''}>Node: Cloud</option>
            <option value="pc" ${thread.node === 'pc' ? 'selected' : ''}>Node: PC</option>
          </select>
          <span class="sc-spacer"></span>
          ${showDraftSpec ? `<button type="button" class="sc-draft-btn" data-draft-spec="${escapeHtml(scope)}">Draft spec</button>` : ''}
          ${thread.pending ? `<button type="button" class="sc-draft-btn" style="color:#dc2626;border-color:#dc2626" data-stop-turn="${escapeHtml(scope)}">Stop</button>` : `<button type="submit" class="sc-send-btn">${editMsg ? 'Save' : 'Send'}</button>`}
        </div>
      </form>
    </div>`;
  }

  function renderProjectsTab() {
    const visible = filterProjects(state.projects, {
      status: state.statusFilter,
      query: state.searchQuery,
      sort: state.sortBy,
      showArchived: state.showArchived
    });
    const archivedCount = state.projects.filter((p) => p.archived).length;
    const selected = visible.find((p) => p.id === state.selectedProjectId) || visible[0] || null;
    if (selected) state.selectedProjectId = selected.id;

    const sortHtml = SORT_OPTIONS.map(([val, lbl]) => `<option value="${val}" ${state.sortBy === val ? 'selected' : ''}>${lbl}</option>`).join('');
    const pillsHtml = STATUS_FILTERS.map((key) => {
      const label = key || 'all';
      const active = state.statusFilter === key;
      return `<button type="button" class="glow-pill ${active ? 'is-active' : ''}" data-filter-status="${key}" data-status="${key}" aria-pressed="${active}">${label}</button>`;
    }).join('');

    const listHtml = visible.length
      ? visible.map((proj) => {
          const st = projectStatus(proj);
          const doneChecks = proj.checklist.filter((c) => c.done).length;
          const menuOpen = state.openMenuId === proj.id;
          return `<div class="proj-card-wrap ${proj.id === state.selectedProjectId ? 'is-selected' : ''}">
            <div class="proj-card-top">
              <div class="proj-card-badges">
                <span class="glow-pill" data-status="${st}">${st}</span>
                ${proj.pinned ? '<span class="glow-pill" data-status="pinned">pinned</span>' : ''}
              </div>
              <div class="proj-dots-wrap">
                <button type="button" class="proj-dots-btn" data-menu-toggle="${escapeHtml(proj.id)}" aria-label="Options for ${escapeHtml(proj.title)}" aria-expanded="${menuOpen}">${ICONS.dots}</button>
                ${menuOpen ? `<div class="card-popover-menu" role="menu">
                  <button type="button" class="menu-item" data-proj-pin="${escapeHtml(proj.id)}" role="menuitem"><span class="mi-ico">${ICONS.pin}</span><span>${proj.pinned ? 'Unpin project' : 'Pin project'}</span></button>
                  <button type="button" class="menu-item" data-select-proj="${escapeHtml(proj.id)}" role="menuitem"><span class="mi-ico">${ICONS.open}</span><span>Open project</span></button>
                  ${proj.stageIndex === 0 ? `<button type="button" class="menu-item" data-quick-spec="${escapeHtml(proj.id)}" role="menuitem"><span class="mi-ico">${ICONS.spec}</span><span>Draft spec</span></button>` : ''}
                  <button type="button" class="menu-item menu-item-danger" data-proj-archive="${escapeHtml(proj.id)}" role="menuitem"><span class="mi-ico">${ICONS.archive}</span><span>${proj.archived ? 'Unarchive' : 'Archive'}</span></button>
                </div>` : ''}
              </div>
            </div>
            <button type="button" class="proj-card-select" data-select-proj="${escapeHtml(proj.id)}">
              <div class="project-item-title">${escapeHtml(proj.title)}</div>
              <div class="project-item-meta">${escapeHtml(proj.stack)} &bull; ${doneChecks}/${proj.checklist.length} checks</div>
            </button>
          </div>`;
        }).join('')
      : `<div class="proj-card-wrap"><div class="project-item-meta">${state.statusFilter === 'draft' ? 'No draft projects. Tap + to start one.' : 'No matching projects in this view.'}</div></div>`;

    let detailHtml = '';
    if (selected) {
      const stageName = STAGES[selected.stageIndex];
      const st = projectStatus(selected);
      const trackHtml = STAGES.map((name, idx) => {
        const cls = idx < selected.stageIndex ? 'is-done' : idx === selected.stageIndex ? 'is-current' : '';
        const symbol = idx < selected.stageIndex ? '&#10003;' : String(idx + 1);
        return `<div class="track-step ${cls}"><div class="track-node">${symbol}</div><div class="track-label">${name}</div></div>`;
      }).join('');

      const checklistHtml = selected.checklist.map((item, idx) => `
        <label class="check-row ${item.done ? 'is-checked' : ''}">
          <input type="checkbox" data-check-idx="${idx}" ${item.done ? 'checked' : ''} />
          <span>${escapeHtml(item.text)}</span>
        </label>
      `).join('');

      let gateHtml = '';
      if (stageName === 'Idea') {
        gateHtml = `<div class="gate-bar"><div class="gate-text">Next step: draft the file-level Spec before requesting approval.</div><button type="button" class="btn-emerald" id="advance-stage-btn">Generate Spec</button></div>`;
      } else if (stageName === 'Spec') {
        gateHtml = `<div class="gate-bar"><div class="gate-text">Spec is ready. Submit it to the human Approval gate.</div><button type="button" class="btn-emerald" id="advance-stage-btn">Submit for Approval</button></div>`;
      } else if (stageName === 'Approve') {
        gateHtml = `<div class="gate-bar"><div class="gate-text">Human gate: review the spec and checklist above before code execution starts.</div><button type="button" class="btn-emerald" id="approve-gate-btn">Approve Build Plan</button></div>`;
      } else if (stageName === 'Building') {
        gateHtml = `<div class="gate-bar"><div class="gate-text">Build is running in the Hub. Mark Verified once all checks pass.</div><button type="button" class="btn-emerald" id="advance-stage-btn">Mark Verified</button></div>`;
      } else {
        gateHtml = `<div class="gate-bar"><div class="gate-text">Verified: all stages and checks completed cleanly.</div><span class="glow-pill" data-status="live">live</span></div>`;
      }

      detailHtml = `<div class="project-detail">
        <div class="detail-header">
          <div>
            <h3>${escapeHtml(selected.title)}</h3>
            <p class="detail-summary">${escapeHtml(selected.summary)}</p>
          </div>
          <div class="proj-card-badges">
            <span class="glow-pill" data-status="${st}">${st}</span>
            ${selected.pinned ? '<span class="glow-pill" data-status="pinned">pinned</span>' : ''}
          </div>
        </div>
        <div class="stage-track" aria-label="5-stage build progress">${trackHtml}</div>
        <div class="spec-box">
          <div class="spec-box-title">Spec Preview</div>
          <div class="spec-grid">
            <div class="spec-kv"><strong>Target Files</strong><span>${escapeHtml(selected.spec.files)}</span></div>
            <div class="spec-kv"><strong>Safety Boundary</strong><span>${escapeHtml(selected.spec.boundary)}</span></div>
            <div class="spec-kv" style="grid-column: 1 / -1;"><strong>Test Plan</strong><span>${escapeHtml(selected.spec.tests)}</span></div>
          </div>
        </div>
        <div>
          <div class="spec-box-title" style="margin-bottom:8px;">Pre-flight Checklist</div>
          <div class="checklist">${checklistHtml}</div>
        </div>
        ${gateHtml}
        ${renderComposerHtml(selected.id, {
          title: 'Project Input Engine',
          placeholder: 'Describe a change, attach a sample file, or reply to a message...'
        })}
      </div>`;
    } else {
      detailHtml = '<div class="project-detail"><p class="detail-summary">Select a project or switch filters to inspect its spec and Input Engine.</p></div>';
    }

    const newModalHtml = state.newModalOpen
      ? `<div class="sc-modal-backdrop" id="sc-new-backdrop" role="presentation">
          <div class="sc-modal" role="dialog" aria-modal="true" aria-labelledby="sc-new-title">
            <div class="sc-modal-head">
              <h3 id="sc-new-title">New project</h3>
              <div class="sc-modal-acts">
                <button type="button" class="build-ideas" data-build-ideas aria-label="Ideas" title="Ideas">${ICONS.bulb}</button><button type="button" class="sc-brainstorm-btn" id="sc-modal-brainstorm" aria-label="Brainstorm in full screen" title="Brainstorm in full screen">${ICONS.bulb}</button>
                <button type="button" class="sc-close-btn" id="sc-modal-close" aria-label="Close" title="Close">&times;</button>
              </div>
            </div>
            ${renderComposerHtml('new', {
              showTitle: false,
              placeholder: 'Send a message to discuss your idea, or draft a spec when you are ready...',
              showDraftSpec: true
            })}
          </div>
        </div>`
      : '';

    const historyModalHtml = state.historyScope
      ? `<div class="sc-modal-backdrop" id="sc-history-backdrop" role="presentation">
          <div class="sc-modal sc-history-modal" role="dialog" aria-modal="true" aria-labelledby="sc-history-title">
            <div class="sc-modal-head">
              <h3 id="sc-history-title">${state.historyScope === 'new' ? 'New project history' : 'Project conversation history'}</h3>
              <div class="sc-modal-acts">
                <button type="button" class="sc-close-btn" id="sc-history-close" aria-label="Close history" title="Close">&times;</button>
              </div>
            </div>
            ${renderComposerHtml(state.historyScope, {
              showTitle: false,
              placeholder: 'Continue the thread, quote a message, or attach a file...',
              showDraftSpec: state.historyScope === 'new',
              fullStream: true
            })}
          </div>
        </div>`
      : '';

    const searchFocused = document.activeElement?.id === 'proj-search-input';
    const searchPos = searchFocused ? document.activeElement.selectionStart : null;

    appBody.innerHTML = `
      ${state.flashMsg ? `<div class="flash-banner">${escapeHtml(state.flashMsg)}</div>` : ''}
      <div class="proj-header-row">
        <div class="proj-header-left">
          <h3 class="proj-header-title">Projects</h3>
          <span class="proj-count-badge" id="proj-visible-count">${visible.length}</span>
        </div>
        <div class="build-project-actions"><button type="button" class="build-ideas" data-build-ideas aria-label="Ideas" title="Ideas">${ICONS.bulb}</button><button type="button" class="proj-add-circle" id="open-new-project-btn" aria-label="New project" title="New project">${ICONS.plus}</button></div>
      </div>
      <div class="proj-toolbar">
        <label class="proj-search-wrap" aria-label="Search projects">
          <span class="proj-search-ico">${ICONS.search}</span>
          <input type="search" id="proj-search-input" class="proj-search-input" value="${escapeHtml(state.searchQuery)}" placeholder="Search projects..." autocomplete="off" />
        </label>
        <select id="proj-sort-select" class="proj-sort-select" aria-label="Sort projects">${sortHtml}</select>
      </div>
      <div class="proj-status-row" role="group" aria-label="Filter projects by status">${pillsHtml}</div>
      ${state.showArchived ? '<div class="archived-toggle-row">Showing archived projects &middot; <button type="button" class="archived-toggle-btn" id="toggle-archived-btn">Back to active</button></div>' : ''}
      <div class="projects-layout">
        <div>
          <div class="project-list">${listHtml}</div>
          ${!state.showArchived && archivedCount ? `<div class="archived-toggle-row"><button type="button" class="archived-toggle-btn" id="toggle-archived-btn">Show archived (${archivedCount})</button></div>` : ''}
        </div>
        ${detailHtml}
      </div>
      ${newModalHtml}
      ${historyModalHtml}
    `;

    if (searchFocused) {
      const inp = document.getElementById('proj-search-input');
      if (inp) {
        inp.focus();
        if (searchPos !== null) inp.setSelectionRange(searchPos, searchPos);
      }
    }

    bindProjectsEvents(selected);
  }

  function bindProjectsEvents(selected) {
    document.querySelectorAll('[data-build-ideas]').forEach(control => {
      control.addEventListener('click', () => openIdeas('build', () => state.projects.map(project => ({
        name: project.title, idea: project.summary,
      })), prompt => {
        getThread('new').draft = prompt;
        state.newModalOpen = true;
        render();
        document.querySelector('[data-composer-input="new"]')?.focus();
      }));
    });
    document.getElementById('open-new-project-btn')?.addEventListener('click', () => {
      state.newModalOpen = true;
      state.openMenuId = null;
      render();
    });
    document.getElementById('sc-modal-close')?.addEventListener('click', () => {
      state.newModalOpen = false;
      render();
    });
    document.getElementById('sc-new-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'sc-new-backdrop') {
        state.newModalOpen = false;
        render();
      }
    });
    document.getElementById('sc-modal-brainstorm')?.addEventListener('click', () => {
      state.newModalOpen = false;
      state.historyScope = 'new';
      render();
    });
    document.getElementById('sc-history-close')?.addEventListener('click', () => {
      state.historyScope = null;
      render();
    });
    document.getElementById('sc-history-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'sc-history-backdrop') {
        state.historyScope = null;
        render();
      }
    });

    document.getElementById('proj-search-input')?.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      render();
    });
    document.getElementById('proj-sort-select')?.addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      render();
    });
    document.getElementById('toggle-archived-btn')?.addEventListener('click', () => {
      state.showArchived = !state.showArchived;
      state.openMenuId = null;
      render();
    });

    document.querySelectorAll('[data-filter-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.statusFilter = btn.getAttribute('data-filter-status') || '';
        state.openMenuId = null;
        render();
      });
    });

    document.querySelectorAll('[data-menu-toggle]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-menu-toggle');
        state.openMenuId = state.openMenuId === id ? null : id;
        render();
      });
    });

    document.querySelectorAll('[data-proj-pin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = state.projects.find((x) => x.id === btn.getAttribute('data-proj-pin'));
        if (!p) return;
        p.pinned = !p.pinned;
        p.updatedAt = Date.now();
        state.openMenuId = null;
        state.flashMsg = p.pinned ? `Pinned "${p.title}".` : `Unpinned "${p.title}".`;
        render();
      });
    });

    document.querySelectorAll('[data-proj-archive]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = state.projects.find((x) => x.id === btn.getAttribute('data-proj-archive'));
        if (!p) return;
        p.archived = !p.archived;
        if (p.archived) p.pinned = false;
        p.updatedAt = Date.now();
        state.openMenuId = null;
        state.flashMsg = p.archived ? `Archived "${p.title}".` : `Restored "${p.title}".`;
        render();
      });
    });

    document.querySelectorAll('[data-quick-spec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = state.projects.find((x) => x.id === btn.getAttribute('data-quick-spec'));
        if (!p) return;
        p.stageIndex = 1;
        p.updatedAt = Date.now();
        state.selectedProjectId = p.id;
        state.openMenuId = null;
        state.flashMsg = `Drafted spec for "${p.title}".`;
        render();
      });
    });

    document.querySelectorAll('[data-select-proj]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedProjectId = btn.getAttribute('data-select-proj');
        state.openMenuId = null;
        state.flashMsg = '';
        render();
      });
    });

    // Unified Input Engine bindings
    document.querySelectorAll('[data-open-history]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.historyScope = btn.getAttribute('data-open-history');
        render();
      });
    });
    document.querySelectorAll('[data-composer-input]').forEach((el) => {
      el.addEventListener('input', () => {
        getThread(el.getAttribute('data-composer-input')).draft = el.value;
      });
    });
    document.querySelectorAll('[data-mode-select]').forEach((el) => {
      el.addEventListener('change', () => {
        getThread(el.getAttribute('data-mode-select')).mode = el.value;
      });
    });
    document.querySelectorAll('[data-node-select]').forEach((el) => {
      el.addEventListener('change', () => {
        getThread(el.getAttribute('data-node-select')).node = el.value;
      });
    });
    document.querySelectorAll('[data-stop-turn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const thread = getThread(btn.getAttribute('data-stop-turn'));
        thread.pending = false;
        state.flashMsg = 'Stopped in-flight turn.';
        render();
      });
    });
    document.querySelectorAll('[data-attach-sample]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.getAttribute('data-attach-sample');
        const thread = getThread(scope);
        const samples = ['spec-notes.md', 'schema.json', 'wireframe.svg', 'checklist.txt'];
        const next = samples.find((s) => !thread.attachments.includes(s));
        if (next) thread.attachments.push(next);
        render();
      });
    });
    document.querySelectorAll('[data-rm-attach]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const thread = getThread(btn.getAttribute('data-scope'));
        thread.attachments.splice(Number(btn.getAttribute('data-rm-attach')), 1);
        render();
      });
    });
    document.querySelectorAll('[data-msg-reply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const thread = getThread(btn.getAttribute('data-scope'));
        thread.editId = null;
        thread.quoteId = btn.getAttribute('data-msg-reply');
        render();
      });
    });
    document.querySelectorAll('[data-msg-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const thread = getThread(btn.getAttribute('data-scope'));
        const msg = thread.messages.find((m) => m.id === btn.getAttribute('data-msg-edit'));
        if (!msg) return;
        thread.quoteId = null;
        thread.editId = msg.id;
        thread.draft = msg.text;
        render();
      });
    });
    document.querySelectorAll('[data-clear-quote]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const thread = getThread(btn.getAttribute('data-clear-quote'));
        thread.quoteId = null;
        if (thread.editId) {
          thread.editId = null;
          thread.draft = '';
        }
        render();
      });
    });
    document.querySelectorAll('[data-msg-retry]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.getAttribute('data-scope');
        const thread = getThread(scope);
        const msg = thread.messages.find((m) => m.id === btn.getAttribute('data-msg-retry'));
        if (!msg) return;
        msg.status = 'delivered';
        thread.messages.push({
          id: 'm-' + Date.now(),
          role: 'assistant',
          replyTo: msg.id,
          text: simulatedReply(msg.text, thread.mode, msg.attachments || [], null),
          status: 'delivered',
          time: nowTime()
        });
        render();
      });
    });
    document.querySelectorAll('[data-draft-spec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const thread = getThread('new');
        const idea = (thread.draft || thread.messages.filter((m) => m.role === 'user').at(-1)?.text || '').trim();
        if (!idea) {
          state.flashMsg = 'Type a short idea before tapping Draft spec.';
          render();
          return;
        }
        const title = idea.split('\n')[0].replace(/^(build|make|create)\s+/i, '').slice(0, 48);
        const newProj = {
          id: 'proj-' + Date.now(),
          title: title.charAt(0).toUpperCase() + title.slice(1),
          stack: 'Node CLI',
          stageIndex: 1, // Spec -> draft
          pinned: false,
          archived: false,
          updatedAt: Date.now(),
          summary: idea,
          spec: {
            files: 'src/index.js, test/basic.test.js',
            boundary: 'Local workspace only, zero network writes',
            tests: 'Smoke test + input validation cases'
          },
          checklist: [
            { text: 'Define target input and output schema', done: true },
            { text: 'Add dry-run flag for safe preview', done: false }
          ]
        };
        state.projects.unshift(newProj);
        state.statusFilter = 'draft';
        state.selectedProjectId = newProj.id;
        state.newModalOpen = false;
        state.historyScope = null;
        thread.draft = '';
        thread.attachments = [];
        state.flashMsg = `Drafted spec for "${newProj.title}" (visible under draft pill).`;
        render();
      });
    });
    document.querySelectorAll('[data-composer-form]').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const scope = form.getAttribute('data-composer-form');
        const thread = getThread(scope);
        const text = thread.draft.trim();
        if (!text) return;
        if (thread.editId) {
          const target = thread.messages.find((m) => m.id === thread.editId);
          if (target) {
            target.text = text;
            target.edited = true;
            const replyIdx = thread.messages.findIndex((m) => m.role === 'assistant' && m.replyTo === target.id);
            const updatedReply = simulatedReply(text, thread.mode, target.attachments || [], null);
            if (replyIdx >= 0) thread.messages[replyIdx].text = updatedReply;
          }
          thread.editId = null;
          thread.draft = '';
          render();
          return;
        }
        const quoteMsg = thread.quoteId ? thread.messages.find((m) => m.id === thread.quoteId) : null;
        const userMsg = {
          id: 'm-' + Date.now(),
          role: 'user',
          text,
          replyTo: quoteMsg?.id,
          attachments: thread.attachments.length ? [...thread.attachments] : undefined,
          status: /\bfail\b/i.test(text) ? 'failed' : 'delivered',
          time: nowTime()
        };
        thread.messages.push(userMsg);
        if (userMsg.status === 'delivered') {
          thread.messages.push({
            id: 'm-' + (Date.now() + 1),
            role: 'assistant',
            replyTo: userMsg.id,
            text: simulatedReply(text, thread.mode, thread.attachments, quoteMsg),
            status: 'delivered',
            time: nowTime()
          });
        }
        thread.draft = '';
        thread.attachments = [];
        thread.quoteId = null;
        render();
      });
    });

    if (selected) {
      document.querySelectorAll('[data-check-idx]').forEach((box) => {
        box.addEventListener('change', () => {
          const idx = Number(box.getAttribute('data-check-idx'));
          if (selected.checklist[idx]) {
            selected.checklist[idx].done = box.checked;
            render();
          }
        });
      });
      document.getElementById('advance-stage-btn')?.addEventListener('click', () => {
        if (selected.stageIndex < STAGES.length - 1) {
          selected.stageIndex += 1;
          selected.updatedAt = Date.now();
          if (projectStatus(selected) !== 'draft' && state.statusFilter === 'draft') state.statusFilter = '';
          state.flashMsg = `Advanced "${selected.title}" to ${STAGES[selected.stageIndex]}.`;
          render();
        }
      });
      document.getElementById('approve-gate-btn')?.addEventListener('click', () => {
        selected.stageIndex = 3;
        selected.updatedAt = Date.now();
        state.hubSteps.unshift({
          id: 'step-' + Date.now(),
          project: selected.title,
          title: `Execute approved build plan for ${selected.title}`,
          status: 'Running',
          progress: 25,
          detail: 'Started just now • local runner',
          error: ''
        });
        state.flashMsg = `Approved "${selected.title}". Build step is now Running in the Hub tab.`;
        render();
      });
    }
  }

  function renderHubTab() {
    const counts = {
      Waiting: state.hubSteps.filter(step => step.status === 'Waiting').length,
      Running: state.hubSteps.filter((s) => s.status === 'Running').length,
      Queued: state.hubSteps.filter((s) => s.status === 'Queued').length,
      Failed: state.hubSteps.filter((s) => s.status === 'Failed').length
    };
    const now = Date.now();
    const cardsHtml = state.hubSteps.filter(step => step.status in counts).map((step) => {
      let actionHtml = '';
      if (step.status === 'Waiting') actionHtml = `<button type="button" class="btn-outline" data-queue-step="${escapeHtml(step.id)}">Queue</button>`;
      else if (step.status === 'Running') actionHtml = `<button type="button" class="btn-emerald" data-complete-step="${escapeHtml(step.id)}">Mark Complete</button>`;
      else if (step.status === 'Queued') actionHtml = `<button type="button" class="btn-outline" data-start-step="${escapeHtml(step.id)}">Start Now</button>`;
      else if (step.status === 'Failed') actionHtml = `<button type="button" class="btn-amber" data-retry-step="${escapeHtml(step.id)}">Retry</button>`;
      else if (step.status === 'Completed' && step.undoExpiresAt && step.undoExpiresAt > now) {
        const secs = Math.ceil((step.undoExpiresAt - now) / 1000);
        actionHtml = `<button type="button" class="btn-outline" data-undo-step="${escapeHtml(step.id)}">Undo (${secs}s)</button>`;
      }
      const progressHtml = step.status === 'Running' ? `<div class="progress-wrap"><div class="progress-fill" style="width:${step.progress}%"></div></div>` : '';
      const errorHtml = step.status === 'Failed' && step.error ? `<div class="hub-error-note">${escapeHtml(step.error)}</div>` : '';
      return `<div class="hub-card status-${step.status}">
        <div class="hub-card-info">
          <div class="hub-card-top">
            <span class="status-badge badge-${step.status}">${step.status}</span>
            <span class="hub-step-meta">${escapeHtml(step.project)}</span>
          </div>
          <div class="hub-step-title">${escapeHtml(step.title)}</div>
          <div class="hub-step-meta">${escapeHtml(step.detail)}</div>
          ${errorHtml}
          ${progressHtml}
        </div>
        <div class="hub-actions">${actionHtml}</div>
      </div>`;
    }).join('');

    appBody.innerHTML = `
      ${state.flashMsg ? `<div class="flash-banner">${escapeHtml(state.flashMsg)}</div>` : ''}
      <div class="hub-metrics">
        <div class="metric-box"><div class="metric-box-val" style="color:var(--amber);">${counts.Waiting}</div><div class="metric-box-lbl">Waiting</div></div>
        <div class="metric-box"><div class="metric-box-val" style="color:var(--blue);">${counts.Running}</div><div class="metric-box-lbl">Running</div></div>
        <div class="metric-box"><div class="metric-box-val" style="color:var(--indigo);">${counts.Queued}</div><div class="metric-box-lbl">Queued</div></div>
        <div class="metric-box"><div class="metric-box-val" style="color:var(--danger);">${counts.Failed}</div><div class="metric-box-lbl">Failed</div></div>

      </div>
      <div class="hub-list">${cardsHtml}</div>
      <details class="build-gates"><summary>Try the safety checks</summary><div class="gates-grid" aria-label="Safety and readback checks">
        <div class="gate-card">
          <div class="gate-card-head">
            <span class="spec-box-title" style="margin-bottom:0;">Pre-Flight Shell Vetoes (steward-hook)</span>
            <span class="status-badge ${state.lastVeto.permission === 'deny' ? 'badge-Failed' : 'badge-Completed'}">${state.lastVeto.permission === 'deny' ? 'DENIED' : 'ALLOWED'}</span>
          </div>
          <p class="gate-card-desc">Test deterministic shell vetoes before any agent command runs:</p>
          <div class="gate-btns">
            <button type="button" class="gate-chip" data-veto-cmd="git push origin main --force">git push origin main --force</button>
            <button type="button" class="gate-chip" data-veto-cmd="rm -rf /">rm -rf /</button>
            <button type="button" class="gate-chip" data-veto-cmd="cat .env">cat .env</button>
            <button type="button" class="gate-chip" data-veto-cmd="vercel --prod">vercel --prod</button>
            <button type="button" class="gate-chip" data-veto-cmd="npm test">npm test</button>
          </div>
          <div class="gate-result ${state.lastVeto.permission === 'deny' ? 'is-deny' : 'is-allow'}">
            <strong>${escapeHtml(state.lastVeto.command)}</strong>: ${escapeHtml(state.lastVeto.message)}
          </div>
        </div>
        <div class="gate-card">
          <div class="gate-card-head">
            <span class="spec-box-title" style="margin-bottom:0;">Output Readback Gate (result-gate)</span>
            <span class="status-badge ${state.lastReadback.ok ? 'badge-Completed' : 'badge-Failed'}">${state.lastReadback.ok ? 'VERIFIED' : 'BLOCKED'}</span>
          </div>
          <p class="gate-card-desc">Verify claimed files exist and pass syntax checks before marking a step done:</p>
          <div class="gate-btns">
            <button type="button" class="gate-chip" data-readback="valid">Check valid deliverable</button>
            <button type="button" class="gate-chip" data-readback="missing">Catch missing ghost file</button>
          </div>
          <div class="gate-result ${state.lastReadback.ok ? 'is-allow' : 'is-deny'}">${escapeHtml(state.lastReadback.summary)}</div>
        </div>
      </div></details>
    `;

    document.querySelectorAll('[data-queue-step]').forEach(button => button.addEventListener('click', () => {
      state.hubSteps.find(step => step.id === button.dataset.queueStep).status = 'Queued';
      render();
    }));
    document.querySelectorAll('[data-veto-cmd]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.lastVeto = evaluateShellVeto(btn.getAttribute('data-veto-cmd'));
        renderHubTab();
      });
    });
    document.querySelectorAll('[data-readback]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-readback');
        if (READBACK_SCENARIOS[key]) {
          state.lastReadback = READBACK_SCENARIOS[key];
          renderHubTab();
        }
      });
    });
    document.querySelectorAll('[data-retry-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const step = state.hubSteps.find((s) => s.id === btn.getAttribute('data-retry-step'));
        if (!step) return;
        step.status = 'Running';
        step.progress = 35;
        step.error = '';
        step.detail = 'Retrying now • local runner';
        state.flashMsg = `Retrying "${step.title}".`;
        render();
      });
    });
    document.querySelectorAll('[data-start-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const step = state.hubSteps.find((s) => s.id === btn.getAttribute('data-start-step'));
        if (!step) return;
        step.status = 'Running';
        step.progress = 20;
        step.detail = 'Started just now • local runner';
        state.flashMsg = `Started "${step.title}".`;
        render();
      });
    });
    document.querySelectorAll('[data-complete-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const step = state.hubSteps.find((s) => s.id === btn.getAttribute('data-complete-step'));
        if (!step) return;
        step.status = 'Completed';
        step.progress = 100;
        step.detail = 'Completed just now • 8s Undo window open';
        step.undoExpiresAt = Date.now() + 8000;
        state.flashMsg = `Completed "${step.title}". You have 8 seconds to Undo.`;
        render();
      });
    });
    document.querySelectorAll('[data-undo-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const step = state.hubSteps.find((s) => s.id === btn.getAttribute('data-undo-step'));
        if (!step) return;
        step.status = 'Running';
        step.progress = 75;
        step.undoExpiresAt = null;
        step.detail = 'Restored to Running via Undo';
        state.flashMsg = `Undid completion for "${step.title}".`;
        render();
      });
    });
  }

  function render() {
    updateHeaderCounts();
    if (state.activeTab === 'projects') renderProjectsTab();
    else renderHubTab();
  }

  setInterval(() => {
    if (state.activeTab !== 'hub') return;
    const now = Date.now();
    const hasActiveUndo = state.hubSteps.some((s) => s.undoExpiresAt && s.undoExpiresAt > now - 1200);
    if (hasActiveUndo) {
      state.hubSteps.forEach((s) => {
        if (s.undoExpiresAt && s.undoExpiresAt <= now) {
          s.undoExpiresAt = null;
          s.detail = 'Finished • verified';
        }
      });
      renderHubTab();
    }
  }, 1000);

  document.addEventListener('click', (e) => {
    if (state.openMenuId && !e.target.closest('.proj-dots-wrap')) {
      state.openMenuId = null;
      render();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.openMenuId) { state.openMenuId = null; render(); }
      else if (state.historyScope) { state.historyScope = null; render(); }
      else if (state.newModalOpen) { state.newModalOpen = false; render(); }
    }
  });

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.getAttribute('data-tab');
      state.flashMsg = '';
      render();
    });
  });

  render();
})();
