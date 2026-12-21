import { bindComposer, setComposerText } from './workspace-ui.js';

// Input Engine: one composer for new ideas and project changes.
// It keeps the draft, attachments, quoted reply, edit state and history
// dialog in one place, and talks to the server through the callbacks given.

const ICONS = {
  clear: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg>',
  plus: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  history: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg>'
};

const DELIVERY = {
  sending: ['Sending', 'M8 4.5V8l2.5 1.5 M14 8a6 6 0 1 1-12 0 6 6 0 0 1 12 0'],
  sent: ['Sent', 'm3 8 3 3 7-7'],
  delivered: ['Delivered', 'm1 8 3 3 7-7 M8 11l7-7'],
  failed: ['Not delivered', 'M8 3v6 M8 12.5v.1']
};

const MODES = [['auto', 'Auto'], ['fast', 'Fast'], ['think', 'Think']];
const NODES = [['auto', 'Auto'], ['cloud', 'Cloud'], ['pc', 'PC']];
const MAX_FILES = 4;
const TEXT_LIMIT = 20000;

function optionALabel(mode = 'auto', node = 'auto') {
  const m = mode === 'fast' ? 'Fast' : mode === 'think' ? 'Think' : '';
  const n = node === 'pc' ? 'PC' : node === 'cloud' ? 'Cloud' : '';
  return m && n ? `${m} · ${n}` : (m || n || 'Auto');
}

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter(Boolean));
  return node;
}

function tick(state) {
  const [label, path] = DELIVERY[state] || DELIVERY.sent;
  return el('span', {
    class: 'input-engine-tick', 'data-delivery': state, role: 'img', 'aria-label': label, title: label,
    html: `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`
  });
}

async function readFile(file) {
  const textual = /^text\/|json|xml|csv|markdown|javascript|yaml/.test(file.type) || /\.(md|txt|csv|json|js|ts|css|html|ya?ml)$/i.test(file.name);
  const base = { name: file.name, type: file.type || 'file', size: file.size };
  if (!textual || file.size > TEXT_LIMIT * 2) return base;
  return { ...base, text: (await file.text()).slice(0, TEXT_LIMIT) };
}

export function mountInputEngine(host, {
  title,
  scope,
  tools = [],
  placeholder,
  load,
  send,
  stop,
  retry,
  edit,
  clear,
  actions = [],
  showTitle = true,
  emptyText = 'No messages yet.'
}) {
  host.className = 'input-engine';
  if (scope) host.dataset.inputScope = scope;
  host.replaceChildren();

  let routeMode = 'auto';
  let routeNode = 'auto';
  try {
    const saved = scope && JSON.parse(sessionStorage.getItem(`route:${scope}`) || 'null');
    if (saved && typeof saved === 'object') {
      if (['auto', 'fast', 'think'].includes(saved.mode)) routeMode = saved.mode;
      if (['auto', 'cloud', 'pc'].includes(saved.node)) routeNode = saved.node;
    }
  } catch {}

  const input = el('textarea', { maxlength: '10000', rows: '3', 'aria-label': `${title} message`, placeholder });
  const fileInput = el('input', { type: 'file', multiple: true, hidden: true, 'aria-hidden': 'true', tabindex: '-1' });
  const attachButton = el('button', { type: 'button', class: 'input-engine-icon input-engine-attach', 'aria-label': 'Attach files', title: 'Attach files', html: ICONS.plus });
  const routeButton = el('button', { type: 'button', class: 'input-engine-route-btn', 'aria-haspopup': 'true', 'aria-expanded': 'false', text: optionALabel(routeMode, routeNode) });
  const modeButtons = MODES.map(([value, label]) => el('button', { type: 'button', 'data-route-mode': value, class: routeMode === value ? 'is-active' : '', text: label }));
  const nodeButtons = NODES.map(([value, label]) => el('button', { type: 'button', 'data-route-node': value, class: routeNode === value ? 'is-active' : '', text: label }));
  const routePopover = el('div', { class: 'input-engine-route-popover', hidden: true }, [
    el('div', { class: 'input-engine-route-group' }, [el('span', { text: 'Mode' }), el('div', { class: 'input-engine-seg' }, modeButtons)]),
    el('div', { class: 'input-engine-route-group' }, [el('span', { text: 'Node' }), el('div', { class: 'input-engine-seg' }, nodeButtons)]),
  ]);
  const routeWrap = el('div', { class: 'input-engine-route-wrap' }, [routeButton, routePopover]);
  const stopButton = el('button', { type: 'button', class: 'input-engine-stop', text: 'Stop', hidden: true });
  const sendButton = el('button', { type: 'submit', class: 'input-engine-send', text: 'Send' });
  const status = el('p', { class: 'input-engine-status', 'aria-live': 'polite' });
  const chips = el('div', { class: 'input-engine-chips', hidden: true });
  const quoteText = el('blockquote');
  const quoteLabel = el('span', { class: 'input-engine-quote-label', text: 'Replying to' });
  const quoteClose = el('button', { type: 'button', class: 'input-engine-icon', 'aria-label': 'Remove quote', text: '\u00d7' });
  const quote = el('div', { class: 'input-engine-quote', hidden: true }, [quoteLabel, quoteText, quoteClose]);
  const actionButtons = actions.map(action => el('button', { type: 'button', class: 'input-engine-action', text: action.label }));
  const form = el('form', { class: 'input-engine-form' }, [
    quote, chips, input,
    el('div', { class: 'input-engine-tools' }, [attachButton, fileInput, routeWrap, el('span', { class: 'input-engine-spacer' }), ...tools, ...actionButtons, stopButton, sendButton]),
    status
  ]);

  function syncRoute() {
    routeButton.textContent = optionALabel(routeMode, routeNode);
    modeButtons.forEach(b => b.classList.toggle('is-active', b.dataset.routeMode === routeMode));
    nodeButtons.forEach(b => b.classList.toggle('is-active', b.dataset.routeNode === routeNode));
    try { if (scope) sessionStorage.setItem(`route:${scope}`, JSON.stringify({ mode: routeMode, node: routeNode })); } catch {}
  }
  routeButton.addEventListener('click', e => {
    e.stopPropagation();
    routePopover.hidden = !routePopover.hidden;
    routeButton.setAttribute('aria-expanded', String(!routePopover.hidden));
  });
  routePopover.addEventListener('click', e => e.stopPropagation());
  modeButtons.forEach(b => b.addEventListener('click', () => { routeMode = b.dataset.routeMode; syncRoute(); }));
  nodeButtons.forEach(b => b.addEventListener('click', () => { routeNode = b.dataset.routeNode; syncRoute(); }));
  document.addEventListener('click', () => { routePopover.hidden = true; routeButton.setAttribute('aria-expanded', 'false'); });

  const historyButton = el('button', { type: 'button', class: 'input-engine-history', 'aria-haspopup': 'dialog', html: `${ICONS.history}<span>History</span>` });
  const bar = el('div', { class: 'input-engine-bar' }, [showTitle ? el('strong', { text: title }) : el('span'), historyButton]);
  const preview = el('div', { class: 'input-engine-preview' });
  const inline = el('div', { class: 'input-engine-inline' }, [preview, form]);

  const clearButton = el('button', { type: 'button', class: 'input-engine-icon input-engine-clear', 'aria-label': 'Clear history', title: 'Clear history', html: ICONS.clear });
  const closeButton = el('button', { type: 'button', class: 'input-engine-close', text: 'Close' });
  const confirmation = el('p', { class: 'input-engine-confirm', role: 'status', hidden: true, text: 'Tap Clear history again to confirm.' });
  const stream = el('div', { class: 'input-engine-stream', role: 'log', 'aria-label': 'Messages' });
  const dialogComposer = el('div', { class: 'input-engine-dialog-composer' });
  const dialog = el('dialog', { class: 'input-engine-dialog', 'aria-label': `${title} history` }, [
    el('div', { class: 'input-engine-dialog-inner' }, [
      el('div', { class: 'input-engine-bar' }, [el('h2', { text: `${title} history` }), el('div', { class: 'input-engine-actions' }, [clearButton, closeButton])]),
      confirmation, stream, dialogComposer
    ])
  ]);
  host.append(bar, inline, dialog);

  let messages = [];
  let local = [];
  let attachments = [];
  let quoted;
  let editing;
  let busy = false;
  let activeAbort = null;
  let counter = 0;

  function setQuote(message) {
    quoted = message;
    quote.hidden = !message;
    quoteLabel.textContent = message?.role === 'assistant' ? 'Replying to the agent' : 'Replying to you';
    quoteText.textContent = message ? message.text.slice(0, 220) : '';
  }

  function setEditing(message) {
    editing = message;
    if (message) {
      setQuote();
      quote.hidden = false;
      quoteLabel.textContent = 'Editing message';
      quoteText.textContent = message.text.slice(0, 220);
      input.value = message.text;
      sendButton.textContent = 'Save';
      input.focus();
    } else {
      quote.hidden = !quoted;
      sendButton.textContent = 'Send';
    }
  }

  function renderChips() {
    chips.hidden = !attachments.length;
    chips.replaceChildren(...attachments.map((file, index) => el('span', { class: 'input-engine-chip' }, [
      el('span', { text: file.name }),
      el('button', { type: 'button', 'aria-label': `Remove ${file.name}`, text: '\u00d7', onclick: () => { attachments.splice(index, 1); renderChips(); } })
    ])));
  }

  function bubble(message, byId) {
    const isUser = message.role === 'user';
    const node = el('article', { class: `input-engine-message is-${message.role}` });
    node.append(el('strong', { text: isUser ? 'You' : 'Agent' }));
    const parent = byId.get(message.replyTo);
    if (parent && isUser) node.append(el('blockquote', { text: parent.text.slice(0, 180) }));
    node.append(el('p', { text: message.text }));
    if (message.attachments?.length) {
      node.append(el('div', { class: 'input-engine-files' }, message.attachments.map(file => el('span', { class: 'input-engine-chip', text: file.name }))));
    }
    const meta = el('div', { class: 'input-engine-meta' });
    const state = message.local ? message.status : isUser ? (message.status === 'failed' ? 'failed' : message.status === 'sending' ? 'sending' : 'delivered') : '';
    if (!message.local && message.status !== 'sending') {
      meta.append(el('button', { type: 'button', text: 'Reply', onclick: () => { setEditing(); setQuote(message); input.focus(); } }));
      if (isUser && edit) meta.append(el('button', { type: 'button', text: 'Edit', onclick: () => setEditing(message) }));
    }
    if (message.createdAt) {
      const at = new Date(message.createdAt);
      meta.append(el('time', { datetime: at.toISOString(), text: at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) }));
    }
    if (message.editedAt) meta.append(el('span', { class: 'input-engine-edited', text: 'edited' }));
    if (state) meta.append(tick(state));
    if (state === 'failed') {
      meta.append(el('button', { type: 'button', class: 'input-engine-retry', text: 'Retry', onclick: () => retryMessage(message) }));
      if (message.error) node.append(el('p', { class: 'input-engine-error', text: message.error }));
    }
    node.append(meta);
    return node;
  }

  function render() {
    const all = [...messages, ...local];
    const byId = new Map(messages.map(message => [message.id, message]));
    if (quoted && !byId.has(quoted.id)) setQuote();
    if (editing && !byId.has(editing.id)) setEditing();
    preview.replaceChildren(...all.slice(-2).map(message => bubble(message, byId)));
    if (dialog.open) {
      stream.replaceChildren(...all.map(message => bubble(message, byId)));
      if (!all.length) stream.append(el('p', { class: 'input-engine-empty', text: emptyText }));
      stream.scrollTop = stream.scrollHeight;
    }
    clearButton.disabled = busy || !messages.length;
    sendButton.disabled = busy;
    sendButton.hidden = busy;
    stopButton.hidden = !busy;
  }

  async function run(action) {
    if (busy) return false;
    busy = true;
    activeAbort = new AbortController();
    status.textContent = '';
    render();
    try {
      const result = await action(activeAbort.signal);
      messages = result.messages || [];
      if (result.error) status.textContent = 'The agent did not answer. Tap Retry to try again.';
      return true;
    } catch (error) {
      status.textContent = error?.name === 'AbortError' ? 'Stopped.' : error.message;
      return false;
    } finally {
      activeAbort = null;
      busy = false;
      render();
    }
  }

  stopButton.addEventListener('click', () => {
    if (activeAbort) activeAbort.abort();
    if (stop) Promise.resolve(stop()).catch(() => {});
    status.textContent = 'Stopped.';
  });

  async function deliver(item) {
    item.status = 'sending';
    render();
    const ok = await run(signal => send(item.text, item.replyTo, { attachments: item.attachments, mode: item.mode, node: item.node, signal }));
    if (ok) local = local.filter(entry => entry !== item);
    else {
      item.status = 'failed';
      item.error = status.textContent || 'Not delivered.';
      status.textContent = '';
    }
    render();
    return ok;
  }

  function retryMessage(message) {
    if (message.local) return deliver(message);
    if (retry) run(() => retry(message.id));
  }

  function resetConfirmation() {
    confirmation.hidden = true;
    clearButton.setAttribute('aria-label', 'Clear history');
    clearButton.title = 'Clear history';
  }

  function openHistory() {
    dialogComposer.append(form);
    if (!dialog.open) dialog.showModal();
    render();
    run(load);
  }

  attachButton.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const files = [...fileInput.files].slice(0, MAX_FILES - attachments.length);
    attachments.push(...await Promise.all(files.map(readFile)));
    fileInput.value = '';
    renderChips();
  });
  historyButton.addEventListener('click', openHistory);
  closeButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    resetConfirmation();
    inline.append(form);
    historyButton.focus();
  });
  clearButton.addEventListener('click', () => {
    const confirmDialog = el('dialog', { class: 'input-engine-confirm-modal', 'aria-label': 'Clear chat history' }, [
      el('h3', { text: 'Clear chat history?' }),
      el('p', { text: `Clear all messages in ${title}? Your project spec, plan, and deliverables stay intact.` }),
      el('div', { class: 'input-engine-confirm-actions' }, [
        el('button', { type: 'button', class: 'input-engine-close', text: 'Cancel', onclick: () => confirmDialog.close() }),
        el('button', {
          type: 'button',
          class: 'input-engine-stop',
          text: 'Clear history',
          onclick: async () => {
            confirmDialog.close();
            local = [];
            if (await run(clear)) { setQuote(); setEditing(); }
          }
        })
      ])
    ]);
    confirmDialog.addEventListener('close', () => confirmDialog.remove(), { once: true });
    host.append(confirmDialog);
    confirmDialog.showModal();
  });
  quoteClose.addEventListener('click', () => {
    if (editing) { setEditing(); input.value = ''; }
    setQuote();
    input.focus();
  });
  bindComposer(input, form, scope);
  actions.forEach((action, index) => actionButtons[index].addEventListener('click', async () => {
    if (busy) return;
    const text = input.value.trim();
    busy = true;
    render();
    try {
      await action.run(text, { messages, attachments });
      if (input.value.trim() === text) setComposerText(input, '');
      attachments = [];
      renderChips();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      render();
    }
  }));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    event.stopPropagation();
    const text = input.value.trim();
    if (!text || busy) return;
    resetConfirmation();
    if (editing) {
      const target = editing;
      if (await run(() => edit(target.id, text))) { setEditing(); if (input.value.trim() === text) setComposerText(input, ''); }
      return;
    }
    const item = { local: true, id: `local-${counter += 1}`, role: 'user', text, replyTo: quoted?.id, attachments: attachments.length ? attachments : undefined, mode: routeMode, node: routeNode, createdAt: Date.now() };
    local.push(item);
    setComposerText(input, '');
    attachments = [];
    renderChips();
    setQuote();
    await deliver(item);
  });

  run(load);
  return {
    host,
    openHistory,
    focus() { input.focus(); },
    setText(text) { setComposerText(input, text); input.focus(); }
  };
}
