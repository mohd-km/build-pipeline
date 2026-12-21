import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { mountChat } from '../server/chat.js';

test('chat follows only the quoted branch and clears only the selected scope', async t => {
  const app = express();
  app.use(express.json());
  const state = { projects: [{ id: 'one' }, { id: 'two' }], steps: [{ projectId: 'one' }] };
  const prompts = [];
  let releaseReply;
  let startReply;
  const replyStarted = new Promise(resolve => { startReply = resolve; });
  mountChat(app, {
    state,
    save() {},
    project(id) {
      const match = state.projects.find(p => p.id === id);
      if (!match) throw new Error('Project not found');
      return match;
    },
    async reply(text, context, project) {
      prompts.push({ text, context: context.map(message => message.text), project: project?.id });
      if (text === 'slow') await new Promise(resolve => {
        releaseReply = resolve;
        startReply();
      });
      return `Answer to ${text}`;
    }
  });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  async function request(path = '/api/chat', body, expectedStatus = 200) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, body ? {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    } : undefined);
    assert.equal(response.status, expectedStatus);
    return response.json();
  }
  const send = body => request('/api/chat', body);
  const { messages: initial } = await send({ text: 'First idea' });
  await send({ text: 'Unrelated idea' });
  await send({ text: 'Follow up', replyTo: initial[1].id });
  await send({ text: 'Change one', projectId: 'one' });
  await send({ text: 'Change two', projectId: 'two' });
  assert.deepEqual(prompts.map(p => p.context), [[], [], ['First idea', 'Answer to First idea'], [], []]);
  assert.equal(prompts.at(-1).project, 'two');
  await request('/api/chat', { text: 'Wrong scope', projectId: 'one', replyTo: initial[0].id }, 400);

  const pending = request('/api/chat', { text: 'slow', projectId: 'one' }, 409);
  await replyStarted;
  await request('/api/chat/clear', { projectId: 'one' });
  releaseReply();
  await pending;
  assert.deepEqual(await request('/api/chat?projectId=one'), { messages: [] });
  assert.equal((await request('/api/chat?projectId=two')).messages.length, 2);
  assert.equal((await request()).messages.length, 6);
  assert.equal(state.projects.length, 2);
  assert.equal(state.steps.length, 1);
});

test('chat supports attachments, editing sent messages, and one-tap retry', async t => {
  const app = express();
  app.use(express.json());
  const state = { projects: [{ id: 'one' }], steps: [] };
  let failOnce = true;
  const seen = [];
  mountChat(app, {
    state,
    save() {},
    project(id) {
      const match = state.projects.find(p => p.id === id);
      if (!match) throw new Error('Project not found');
      return match;
    },
    async reply(text, _context, _project, options) {
      seen.push({ text, mode: options?.mode });
      if (failOnce) {
        failOnce = false;
        throw new Error('Temporary provider timeout');
      }
      return `Reply (${options?.mode}): ${text.slice(0, 40)}`;
    }
  });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  async function post(path, body) {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    assert.equal(res.status, 200);
    return res.json();
  }

  const failed = await post('/api/chat', {
    text: 'Check attached spec',
    mode: 'think',
    attachments: [{ name: 'notes.md', type: 'text/markdown', size: 12, text: 'hello world' }]
  });
  assert.equal(failed.error, 'Temporary provider timeout');
  assert.equal(failed.messages[0].status, 'failed');

  const retried = await post('/api/chat/retry', { id: failed.messages[0].id });
  assert.equal(retried.messages[0].status, 'delivered');
  assert.equal(retried.messages.length, 2);
  assert.match(seen[1].text, /Attached file notes\.md:/);
  assert.equal(seen[1].mode, 'think');

  const edited = await post('/api/chat/edit', { id: failed.messages[0].id, text: 'Updated spec prompt' });
  assert.equal(edited.messages[0].text, 'Updated spec prompt');
  assert.ok(edited.messages[0].editedAt);
  assert.match(edited.messages[1].text, /Updated spec prompt/);
});

test('chat enforces scopeKey isolation, Option A node routing, and /api/chat/stop', async t => {
  const app = express();
  app.use(express.json());
  const state = { projects: [{ id: 'p1' }, { id: 'p2' }], steps: [] };
  const calls = [];
  let releaseSlow;
  let markStarted;
  const started = new Promise(resolve => { markStarted = resolve; });
  mountChat(app, {
    state,
    save() {},
    project(id) {
      const match = state.projects.find(p => p.id === id);
      if (!match) throw new Error('Project not found');
      return match;
    },
    async reply(text, _context, _project, options) {
      calls.push({ text, mode: options?.mode, node: options?.node, scopeKey: options?.scopeKey });
      if (text === 'hang') {
        await new Promise((resolve, reject) => {
          releaseSlow = resolve;
          markStarted();
          options?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })), { once: true });
        });
      }
      return `Done (${options?.mode}/${options?.node})`;
    }
  });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const post = async (path, body, status = 200) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, status);
    return res.json();
  };

  const ok = await post('/api/chat', { projectId: 'p1', scopeKey: 'build:p1', mode: 'think', node: 'pc', text: 'Plan build' });
  assert.equal(ok.messages.length, 2);
  assert.equal(calls[0].node, 'pc');
  assert.equal(calls[0].scopeKey, 'build:p1');

  await post('/api/chat', { projectId: 'p1', scopeKey: 'build:p2', text: 'Cross bleed' }, 400);
  await post('/api/chat', { projectId: 'p1', node: 'jupiter', text: 'Bad node' }, 400);

  const pending = post('/api/chat', { projectId: 'p1', scopeKey: 'build:p1', text: 'hang' });
  await started;
  const stopRes = await post('/api/chat/stop', { projectId: 'p1', scopeKey: 'build:p1' });
  assert.deepEqual(stopRes, { stopped: true, scopeKey: 'build:p1', hadActive: true });
  const stoppedChat = await pending;
  assert.equal(stoppedChat.stopped, true);
  if (releaseSlow) releaseSlow();
});
