const clearIcon = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg>';

export function mountInputEngine(host, { title, placeholder, load, send, clear }) {
  host.className = 'input-engine';
  host.innerHTML = `
    <div class="input-engine-bar">
      <strong>${title}</strong>
      <button type="button" class="input-engine-history" aria-haspopup="dialog">History</button>
    </div>
    <div class="input-engine-inline">
      <div class="input-engine-preview"></div>
      <form class="input-engine-form">
        <div class="input-engine-quote" hidden>
          <blockquote></blockquote>
          <button type="button" aria-label="Remove quote">×</button>
        </div>
        <textarea required maxlength="10000" rows="2"></textarea>
        <button type="submit">Send</button>
        <p class="input-engine-status" aria-live="polite"></p>
      </form>
    </div>
    <dialog class="input-engine-dialog" aria-label="${title} history">
      <div class="input-engine-dialog-inner">
        <div class="input-engine-bar">
          <h2>${title} history</h2>
          <div class="input-engine-actions">
            <button type="button" class="input-engine-clear" aria-label="Clear history" title="Clear history">${clearIcon}</button>
            <button type="button" class="input-engine-close" autofocus>Close</button>
          </div>
        </div>
        <p class="input-engine-confirm" role="status" hidden>Tap Clear history again to confirm.</p>
        <div class="input-engine-stream" role="log" aria-label="Messages"></div>
        <div class="input-engine-dialog-composer"></div>
      </div>
    </dialog>`;

  const find = selector => host.querySelector(selector);
  const inline = find('.input-engine-inline');
  const preview = find('.input-engine-preview');
  const history = find('.input-engine-history');
  const dialog = find('dialog');
  const stream = find('.input-engine-stream');
  const form = find('form');
  const input = find('textarea');
  const sendButton = find('[type="submit"]');
  const status = find('.input-engine-status');
  const quote = find('.input-engine-quote');
  const clearButton = find('.input-engine-clear');
  const confirmation = find('.input-engine-confirm');
  let messages = [];
  let quoted;
  let busy = false;

  input.setAttribute('aria-label', `${title} message`);
  input.placeholder = placeholder;

  function setQuote(message) {
    quoted = message;
    quote.hidden = !message;
    quote.querySelector('blockquote').textContent = message ? message.text : '';
  }

  function render() {
    const byId = new Map(messages.map(message => [message.id, message]));
    const bubbles = list => list.map(message => {
      const bubble = document.createElement('article');
      bubble.className = `input-engine-message is-${message.role}`;
      const author = document.createElement('strong');
      author.textContent = message.role === 'user' ? 'You' : 'Assistant';
      bubble.append(author);
      const parent = byId.get(message.replyTo);
      if (parent && message.role === 'user') {
        const excerpt = document.createElement('blockquote');
        excerpt.textContent = parent.text.slice(0, 180);
        bubble.append(excerpt);
      }
      const text = document.createElement('p');
      text.textContent = message.text;
      const reply = document.createElement('button');
      reply.type = 'button';
      reply.textContent = 'Reply';
      reply.addEventListener('click', () => {
        setQuote(message);
        input.focus();
      });
      bubble.append(text, reply);
      return bubble;
    });
    if (quoted && !byId.has(quoted.id)) setQuote();
    preview.replaceChildren(...bubbles(messages.slice(-2)));
    if (dialog.open) {
      stream.replaceChildren(...bubbles(messages));
      if (!messages.length) stream.textContent = 'No messages yet.';
      stream.scrollTop = stream.scrollHeight;
    }
    clearButton.disabled = busy || !messages.length;
  }

  async function run(action, onSuccess) {
    if (busy) return;
    busy = true;
    sendButton.disabled = clearButton.disabled = true;
    status.textContent = '';
    try {
      ({ messages } = await action());
      onSuccess?.();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      sendButton.disabled = false;
      render();
    }
  }

  function resetConfirmation() {
    confirmation.hidden = true;
    clearButton.setAttribute('aria-label', 'Clear history');
    clearButton.title = 'Clear history';
  }

  history.addEventListener('click', () => {
    find('.input-engine-dialog-composer').append(form);
    dialog.showModal();
    render();
    run(load);
  });
  find('.input-engine-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    resetConfirmation();
    inline.append(form);
    history.focus();
  });
  clearButton.addEventListener('click', () => {
    if (confirmation.hidden) {
      confirmation.hidden = false;
      clearButton.setAttribute('aria-label', 'Confirm clear history');
      clearButton.title = 'Confirm clear history';
      return;
    }
    resetConfirmation();
    run(clear, () => setQuote());
  });
  quote.querySelector('button').addEventListener('click', () => {
    setQuote();
    input.focus();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    event.stopPropagation();
    const text = input.value.trim();
    if (!text) return;
    resetConfirmation();
    run(() => send(text, quoted?.id), () => {
      if (input.value.trim() === text) input.value = '';
      setQuote();
    });
  });
  run(load);
}
