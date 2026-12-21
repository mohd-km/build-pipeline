import { randomUUID } from 'node:crypto';

const MAX_TEXT = 10000;
const MAX_ATTACHMENTS = 4;
const MAX_ATTACHMENT_TEXT = 20000;
const MODES = new Set(['auto', 'fast', 'think']);
const NODES = new Set(['auto', 'cloud', 'pc']);

// Attachments are small local files. Text content travels with the prompt;
// other files are listed by name so the agent knows they exist.
function cleanAttachments(list) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > MAX_ATTACHMENTS) {
    throw new Error(`Attach up to ${MAX_ATTACHMENTS} files.`);
  }
  let budget = MAX_ATTACHMENT_TEXT;
  return list.map(item => {
    const name = typeof item?.name === 'string' ? item.name.trim().slice(0, 200) : '';
    if (!name) throw new Error('Each attachment needs a file name.');
    const type = typeof item.type === 'string' ? item.type.slice(0, 100) : '';
    const size = Number.isFinite(item.size) ? Math.max(0, Math.round(item.size)) : 0;
    let text;
    if (typeof item.text === 'string' && item.text) {
      text = item.text.slice(0, budget);
      budget -= text.length;
    }
    return text ? { name, type, size, text } : { name, type, size };
  });
}

function withAttachments(text, attachments = []) {
  if (!attachments.length) return text;
  const files = attachments.map(file => file.text
    ? `Attached file ${file.name}:\n${file.text}`
    : `Attached file ${file.name} (${file.type || 'file'}, content not included)`);
  return [text, ...files].join('\n\n');
}

export function mountChat(app, { state, project, save, reply }) {
  const histories = state.chats ??= {};
  const inFlight = new Map();

  function scope(projectId) {
    return projectId === undefined || projectId === null ? 'new' : `project:${project(projectId).id}`;
  }

  function expectedScopeKey(projectId) {
    return projectId === undefined || projectId === null ? 'build:new' : `build:${project(projectId).id}`;
  }

  function validateScopeKey(projectId, scopeKey) {
    const expected = expectedScopeKey(projectId);
    if (scopeKey !== undefined && scopeKey !== null && String(scopeKey).trim() !== expected) {
      throw new Error(`Scope key mismatch: expected ${expected}.`);
    }
    return expected;
  }

  function validateNode(node = 'auto') {
    const clean = String(node || 'auto').trim().toLowerCase();
    if (!NODES.has(clean)) throw new Error('Choose auto, cloud or pc.');
    return clean;
  }

  function handle(fn) {
    return async (req, res) => {
      try {
        res.json(await fn(req));
      } catch (error) {
        res.status(error.status === 409 ? 409 : 400).json({ error: error.message });
      }
    };
  }

  function checkText(text) {
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) {
      throw new Error('Enter a message of up to 10,000 characters.');
    }
    return text.trim();
  }

  function persist(rollback) {
    try {
      save();
    } catch (error) {
      rollback?.();
      throw error;
    }
  }

  // Walks the quoted thread from the message being answered back to its root.
  function contextFor(messages, replyTo) {
    const byId = new Map(messages.map(message => [message.id, message]));
    const context = [];
    let size = 0;
    for (let parent = byId.get(replyTo); parent && size < 12000; parent = byId.get(parent.replyTo)) {
      const excerpt = parent.text.slice(0, 12000 - size);
      context.push({ role: parent.role, text: excerpt });
      size += excerpt.length;
    }
    return context.reverse();
  }

  // Produces the assistant answer for a stored user message. A failed reply
  // leaves the message marked failed so the person can retry with one tap.
  async function answer(key, messages, user, projectId, scopeKey) {
    const context = contextFor(messages, user.replyTo);
    const controller = new AbortController();
    const prev = inFlight.get(scopeKey);
    if (prev) prev.abort(new Error('Superseded by a newer message.'));
    inFlight.set(scopeKey, controller);
    let text;
    let failure;
    try {
      text = await reply(
        withAttachments(user.text, user.attachments),
        context,
        projectId === undefined || projectId === null ? undefined : project(projectId),
        { mode: user.mode || 'auto', node: user.node || 'auto', scopeKey, signal: controller.signal }
      );
      if (controller.signal.aborted) {
        throw Object.assign(new Error('Stopped by user.'), { name: 'AbortError' });
      }
    } catch (error) {
      failure = error;
    } finally {
      if (inFlight.get(scopeKey) === controller) inFlight.delete(scopeKey);
    }
    if (histories[key] !== messages) {
      throw Object.assign(new Error('History was cleared while the reply was being prepared.'), { status: 409 });
    }
    if (failure) {
      user.status = 'failed';
      user.error = failure.name === 'AbortError' ? 'Stopped by user.' : (failure.message || 'The agent did not answer.');
      persist();
      return { messages, error: user.error, stopped: failure.name === 'AbortError' };
    }
    user.status = 'delivered';
    delete user.error;
    const assistant = { id: randomUUID(), role: 'assistant', text, replyTo: user.id, createdAt: Date.now() };
    messages.splice(messages.indexOf(user) + 1, 0, assistant);
    persist(() => messages.splice(messages.indexOf(assistant), 1));
    return { messages };
  }

  app.get('/api/chat', handle(req => {
    return { messages: histories[scope(req.query.projectId)] ?? [] };
  }));

  app.post('/api/chat/stop', handle(req => {
    const { projectId, scopeKey } = req.body || {};
    const cleanScope = validateScopeKey(projectId, scopeKey);
    const controller = inFlight.get(cleanScope);
    if (!controller) return { stopped: true, scopeKey: cleanScope, hadActive: false };
    controller.abort(new Error('Stopped by user.'));
    inFlight.delete(cleanScope);
    return { stopped: true, scopeKey: cleanScope, hadActive: true };
  }));

  app.post('/api/chat', handle(async req => {
    const { projectId, replyTo, mode = 'auto', node = 'auto', scopeKey } = req.body;
    const text = checkText(req.body.text);
    if (!MODES.has(mode)) throw new Error('Choose auto, fast or think.');
    const cleanNode = validateNode(node);
    const cleanScope = validateScopeKey(projectId, scopeKey);
    const attachments = cleanAttachments(req.body.attachments);

    const key = scope(projectId);
    const messages = histories[key] ??= [];
    if (replyTo !== undefined && replyTo !== null && !messages.some(message => message.id === replyTo)) {
      throw new Error('That message is no longer in this history.');
    }

    const user = { id: randomUUID(), role: 'user', text, replyTo: replyTo ?? undefined, mode, node: cleanNode, scopeKey: cleanScope, createdAt: Date.now(), status: 'sending' };
    if (attachments.length) user.attachments = attachments;
    messages.push(user);
    return answer(key, messages, user, projectId, cleanScope);
  }));

  app.post('/api/chat/retry', handle(async req => {
    const { projectId, id, scopeKey } = req.body;
    const cleanScope = validateScopeKey(projectId, scopeKey);
    const key = scope(projectId);
    const messages = histories[key] ?? [];
    const user = messages.find(message => message.id === id && message.role === 'user');
    if (!user) throw new Error('That message is no longer in this history.');
    if (user.status !== 'failed') throw new Error('Only failed messages can be retried.');
    user.status = 'sending';
    return answer(key, messages, user, projectId, cleanScope);
  }));

  app.post('/api/chat/edit', handle(async req => {
    const { projectId, id, scopeKey } = req.body;
    const cleanScope = validateScopeKey(projectId, scopeKey);
    const text = checkText(req.body.text);
    const key = scope(projectId);
    const messages = histories[key] ?? [];
    const user = messages.find(message => message.id === id && message.role === 'user');
    if (!user) throw new Error('Only your own messages can be edited.');
    const previous = user.text;
    user.text = text;
    user.editedAt = Date.now();
    const latest = messages.filter(message => message.role === 'user').at(-1) === user;
    if (!latest) {
      persist(() => { user.text = previous; delete user.editedAt; });
      return { messages };
    }
    // Editing the latest message replaces its answer with a fresh one.
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant' && messages[i].replyTo === user.id) messages.splice(i, 1);
    }
    user.status = 'sending';
    return answer(key, messages, user, projectId, cleanScope);
  }));

  app.post('/api/chat/clear', handle(req => {
    const cleanScope = validateScopeKey(req.body?.projectId, req.body?.scopeKey);
    const activeCtrl = inFlight.get(cleanScope);
    if (activeCtrl) { activeCtrl.abort(new Error('History cleared.')); inFlight.delete(cleanScope); }
    const key = scope(req.body.projectId);
    const previous = histories[key];
    delete histories[key];
    persist(() => { if (previous) histories[key] = previous; });
    return { messages: [] };
  }));
}
