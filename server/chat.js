import { randomUUID } from 'node:crypto';

export function mountChat(app, { state, project, save, reply }) {
  const histories = state.chats ??= {};

  function scope(projectId) {
    return projectId === undefined ? 'new' : `project:${project(projectId).id}`;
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

  app.get('/api/chat', handle(req => {
    return { messages: histories[scope(req.query.projectId)] ?? [] };
  }));

  app.post('/api/chat', handle(async req => {
    const { projectId, text, replyTo } = req.body;
    if (typeof text !== 'string' || !text.trim() || text.length > 10000) {
      throw new Error('Enter a message of up to 10,000 characters.');
    }

    const key = scope(projectId);
    const messages = histories[key] ??= [];
    const byId = new Map(messages.map(message => [message.id, message]));
    if (replyTo !== undefined && !byId.has(replyTo)) {
      throw new Error('That message is no longer in this history.');
    }

    const context = [];
    let contextSize = 0;
    for (let parent = byId.get(replyTo); parent && contextSize < 12000; parent = byId.get(parent.replyTo)) {
      const excerpt = parent.text.slice(0, 12000 - contextSize);
      context.push({ role: parent.role, text: excerpt });
      contextSize += excerpt.length;
    }

    const user = { id: randomUUID(), role: 'user', text: text.trim(), replyTo };
    const answer = await reply(user.text, context.reverse(), projectId === undefined ? undefined : project(projectId));
    if (histories[key] !== messages) {
      throw Object.assign(new Error('History was cleared while the reply was being prepared.'), { status: 409 });
    }

    const assistant = { id: randomUUID(), role: 'assistant', text: answer, replyTo: user.id };
    messages.push(user, assistant);
    try {
      save();
    } catch (error) {
      messages.splice(-2);
      throw error;
    }
    return { messages };
  }));

  app.post('/api/chat/clear', handle(req => {
    const key = scope(req.body.projectId);
    const previous = histories[key];
    delete histories[key];
    try {
      save();
    } catch (error) {
      if (previous) histories[key] = previous;
      throw error;
    }
    return { messages: [] };
  }));
}
