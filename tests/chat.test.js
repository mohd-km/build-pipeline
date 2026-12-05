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
