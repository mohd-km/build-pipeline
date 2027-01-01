// Mid-flight steer.
// A person can add a short instruction to a queued or running job. Notes wait in a
// per-job inbox. The runner reads them when the job starts and checks again when the
// attempt finishes: if new notes arrived while it ran, it runs once more with them, up
// to maxRounds. Nothing is lost if a note lands between checks.

export const STEERABLE = new Set(['Awaiting approval', 'Queued', 'Running']);

export function createSteerBus({ maxPerJob = 20, maxLength = 1000, now = Date.now } = {}) {
  const inbox = new Map();
  const log = new Map();
  return {
    steer(jobId, text, { by = 'owner' } = {}) {
      if (typeof text !== 'string' || !text.trim()) throw new Error('Write a steer note');
      if (text.length > maxLength) throw new Error(`Keep steer notes under ${maxLength} characters`);
      const list = inbox.get(jobId) || [];
      if (list.length >= maxPerJob) throw new Error('Too many pending steer notes for this step');
      const entry = { jobId, text: text.trim(), by: String(by).slice(0, 60), at: now() };
      list.push(entry);
      inbox.set(jobId, list);
      return entry;
    },
    pending(jobId) { return [...(inbox.get(jobId) || [])]; },
    take(jobId) {
      const list = inbox.get(jobId) || [];
      inbox.delete(jobId);
      log.set(jobId, [...(log.get(jobId) || []), ...list]);
      return list;
    },
    applied(jobId) { return [...(log.get(jobId) || [])]; },
    clear(jobId) { inbox.delete(jobId); log.delete(jobId); },
  };
}

// Adds steer notes to a prompt. Later notes win when they conflict.
export function applySteer(prompt, notes = []) {
  if (!notes.length) return prompt;
  return `${prompt}\n\nOwner steer notes, oldest first. Follow them; the latest note wins on conflict:\n${notes.map((n, i) => `${i + 1}. ${n.text}`).join('\n')}`;
}

// Runs execute(notes) and re-runs while new notes arrived mid-flight.
export async function runWithSteer(jobId, execute, { bus, maxRounds = 3 } = {}) {
  if (!bus) return { output: await execute([]), rounds: 1, notes: [] };
  const notes = [...bus.take(jobId)];
  let output = await execute(notes);
  let rounds = 1;
  while (rounds < maxRounds && bus.pending(jobId).length) {
    notes.push(...bus.take(jobId));
    output = await execute(notes);
    rounds++;
  }
  return { output, rounds, notes };
}
