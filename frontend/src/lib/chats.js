export const STORAGE_KEY = 'gemini-chatbot:chats:v1';
export const MAX_STORED_CHATS = 30;
export const MAX_STORED_MESSAGES = 100;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_MESSAGE_CHARS = 8000;

export const DOCUMENT_EXTENSIONS = ['.pdf', '.txt'];
export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];

export function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function newChat() {
  return { id: generateId(), title: 'New Chat', messages: [], createdAt: Date.now() };
}

export function titleFrom(message) {
  const clean = message.replace(/\s+/g, ' ').trim();
  return clean.length > 40 ? `${clean.slice(0, 40)}…` : clean || 'New Chat';
}

function extensionOf(name = '') {
  const i = name.lastIndexOf('.');
  return i === -1 ? '' : name.slice(i).toLowerCase();
}

/** Returns an error message, or null when the file is acceptable. */
export function validateFile(file, kind) {
  if (!file) return null;
  const allowed = kind === 'image' ? IMAGE_EXTENSIONS : DOCUMENT_EXTENSIONS;
  if (!allowed.includes(extensionOf(file.name))) {
    return kind === 'image'
      ? 'Unsupported image. Choose a PNG, JPG or WEBP file.'
      : 'Unsupported document. Choose a PDF or TXT file.';
  }
  if (file.size === 0) return 'That file is empty.';
  if (file.size > MAX_FILE_BYTES) return 'File is too large (max 10 MB).';
  return null;
}

/** Load saved chats; never throws. */
export function loadChats(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const chats = parsed.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.messages));
    return chats.length ? chats : null;
  } catch {
    return null;
  }
}

/**
 * Save chats, bounded in count and size. Image previews (data URLs) are
 * dropped because they can exceed the storage quota.
 */
export function saveChats(chats, storage = globalThis.localStorage) {
  const slim = chats.slice(0, MAX_STORED_CHATS).map((chat) => ({
    ...chat,
    messages: chat.messages.slice(-MAX_STORED_MESSAGES).map(({ imageUrl, pending, ...m }) => ({
      ...m,
      hadImage: Boolean(imageUrl) || m.hadImage || undefined,
    })),
  }));
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(slim));
    return true;
  } catch {
    return false;
  }
}
