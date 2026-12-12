/**
 * In-memory chat session store with bounded history and automatic cleanup.
 *
 * - Each chat keeps at most `maxMessages` messages (oldest dropped first).
 * - At most `maxChats` chats are kept; the least recently used is evicted.
 * - Chats idle for longer than `ttlMs` are removed by a periodic sweep.
 */
export const DEFAULTS = Object.freeze({
  maxMessages: 40,
  maxChats: 500,
  ttlMs: 2 * 60 * 60 * 1000, // 2 hours
  sweepIntervalMs: 10 * 60 * 1000, // 10 minutes
});

function emptyChat(now) {
  return {
    messages: [],
    documentText: null,
    documentName: null,
    imageData: null,
    lastActive: now,
  };
}

export class ChatStore {
  constructor(options = {}) {
    this.maxMessages = options.maxMessages ?? DEFAULTS.maxMessages;
    this.maxChats = options.maxChats ?? DEFAULTS.maxChats;
    this.ttlMs = options.ttlMs ?? DEFAULTS.ttlMs;
    this.now = options.now ?? (() => Date.now());
    this.chats = new Map();
    this.timer = null;

    const sweepIntervalMs = options.sweepIntervalMs ?? DEFAULTS.sweepIntervalMs;
    if (sweepIntervalMs > 0) {
      this.timer = setInterval(() => this.sweep(), sweepIntervalMs);
      // Never keep the process alive just for cleanup.
      this.timer.unref?.();
    }
  }

  get size() {
    return this.chats.size;
  }

  has(chatId) {
    return this.chats.has(chatId);
  }

  /** Read a chat without creating it. Refreshes its LRU position. */
  get(chatId) {
    const chat = this.chats.get(chatId);
    if (!chat) return undefined;
    this.touch(chatId, chat);
    return chat;
  }

  getOrCreate(chatId) {
    const existing = this.get(chatId);
    if (existing) return existing;

    const chat = emptyChat(this.now());
    this.chats.set(chatId, chat);
    this.evictOverflow();
    return chat;
  }

  touch(chatId, chat) {
    chat.lastActive = this.now();
    // Re-insert so Map iteration order reflects recency (oldest first).
    this.chats.delete(chatId);
    this.chats.set(chatId, chat);
  }

  addTurn(chatId, userContent, assistantContent) {
    const chat = this.getOrCreate(chatId);
    chat.messages.push({ role: 'user', content: userContent });
    chat.messages.push({ role: 'assistant', content: assistantContent });

    const overflow = chat.messages.length - this.maxMessages;
    if (overflow > 0) {
      // Drop whole turns so history always starts with a user message.
      chat.messages.splice(0, overflow + (overflow % 2));
    }
    return chat;
  }

  reset(chatId) {
    return this.chats.delete(chatId);
  }

  evictOverflow() {
    while (this.chats.size > this.maxChats) {
      const oldestId = this.chats.keys().next().value;
      this.chats.delete(oldestId);
    }
  }

  /** Remove chats idle longer than ttlMs. Returns the number removed. */
  sweep() {
    const cutoff = this.now() - this.ttlMs;
    let removed = 0;
    for (const [id, chat] of this.chats) {
      if (chat.lastActive < cutoff) {
        this.chats.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
