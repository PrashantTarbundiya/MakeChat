// Serialize writes per conversation and fold rapid version changes into the latest snapshot.
export function createSaveQueue(write, onSaved, onFailed) {
  const pending = new Map();
  async function drain(id, entry) {
    while (true) {
      const messages = entry.messages;
      try {
        await write(id, messages, AbortSignal.timeout(30000));
        onSaved();
      } catch (error) {
        if (messages === entry.messages) onFailed(error);
      }
      if (messages === entry.messages) {
        pending.delete(id);
        return;
      }
    }
  }
  return {
    get: id => pending.get(id)?.messages,
    save(id, messages) {
      const existing = pending.get(id);
      if (existing) {
        existing.messages = messages;
        return;
      }
      const entry = { messages };
      pending.set(id, entry);
      return drain(id, entry);
    }
  };
}
