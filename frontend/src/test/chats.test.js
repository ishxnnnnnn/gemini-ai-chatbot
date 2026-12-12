import { describe, it, expect } from 'vitest';
import {
  validateFile, loadChats, saveChats, titleFrom, newChat, STORAGE_KEY, MAX_STORED_CHATS,
} from '../lib/chats';

const fakeFile = (name, size = 10) => ({ name, size });

describe('validateFile', () => {
  it('accepts supported documents and images (case-insensitive)', () => {
    expect(validateFile(fakeFile('a.pdf'), 'document')).toBeNull();
    expect(validateFile(fakeFile('A.TXT'), 'document')).toBeNull();
    expect(validateFile(fakeFile('p.JPEG'), 'image')).toBeNull();
    expect(validateFile(fakeFile('p.webp'), 'image')).toBeNull();
  });

  it('rejects wrong types, empty and oversized files', () => {
    expect(validateFile(fakeFile('a.docx'), 'document')).toMatch(/PDF or TXT/);
    expect(validateFile(fakeFile('a.gif'), 'image')).toMatch(/PNG, JPG or WEBP/);
    expect(validateFile(fakeFile('a.pdf', 0), 'document')).toMatch(/empty/);
    expect(validateFile(fakeFile('a.pdf', 10 * 1024 * 1024 + 1), 'document')).toMatch(/10 MB/);
  });
});

describe('chat persistence', () => {
  it('round-trips chats and strips image data URLs', () => {
    const chat = { ...newChat(), messages: [{ role: 'user', content: 'hi', imageUrl: 'data:image/png;base64,AAA' }] };
    saveChats([chat]);
    const loaded = loadChats();
    expect(loaded[0].messages[0].imageUrl).toBeUndefined();
    expect(loaded[0].messages[0].hadImage).toBe(true);
    expect(loaded[0].messages[0].content).toBe('hi');
  });

  it('caps the number of stored chats', () => {
    const many = Array.from({ length: MAX_STORED_CHATS + 5 }, () => newChat());
    saveChats(many);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toHaveLength(MAX_STORED_CHATS);
  });

  it('ignores corrupted storage', () => {
    localStorage.setItem(STORAGE_KEY, '{not json');
    expect(loadChats()).toBeNull();
  });

  it('titleFrom trims and shortens', () => {
    expect(titleFrom('  hello   world ')).toBe('hello world');
    expect(titleFrom('x'.repeat(60))).toHaveLength(41);
  });
});
