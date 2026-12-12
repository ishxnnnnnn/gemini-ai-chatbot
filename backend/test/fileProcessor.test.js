import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractText, readImageAsBase64, sniffMimeType, validateDocument, validateImage,
  FileValidationError, MAX_DOCUMENT_CHARS,
} from '../utils/fileProcessor.js';
import { SAMPLE_PDF, BLANK_PDF, PNG_BYTES, JPEG_BYTES } from './helpers.js';

const file = (name, buffer) => ({ originalname: name, buffer });

test('sniffMimeType detects PDF, PNG, JPEG, WEBP', () => {
  assert.equal(sniffMimeType(SAMPLE_PDF), 'application/pdf');
  assert.equal(sniffMimeType(PNG_BYTES), 'image/png');
  assert.equal(sniffMimeType(JPEG_BYTES), 'image/jpeg');
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);
  assert.equal(sniffMimeType(webp), 'image/webp');
  assert.equal(sniffMimeType(Buffer.from('hello world')), null);
  assert.equal(sniffMimeType(Buffer.alloc(0)), null);
});

test('extracts text from a real PDF', async () => {
  const { text, truncated } = await extractText(file('doc.pdf', SAMPLE_PDF));
  assert.match(text, /Quarterly revenue was 42 million/);
  assert.match(text, /Revenue grew 17 percent/);
  assert.doesNotMatch(text, / +\n/); // trailing padding removed
  assert.equal(truncated, false);
});

test('extracts text from a PDF with an uppercase extension', async () => {
  const { text } = await extractText(file('REPORT.PDF', SAMPLE_PDF));
  assert.match(text, /Quarterly revenue/);
});

test('extracts and normalizes TXT content', async () => {
  const { text } = await extractText(file('notes.txt', Buffer.from('\uFEFFline one\r\nline two  \r\n\r\n\r\n\r\nend')));
  assert.equal(text, 'line one\nline two\n\nend');
});

test('keeps UTF-8 characters in TXT files', async () => {
  const { text } = await extractText(file('u.txt', Buffer.from('café — ñ — 日本語')));
  assert.equal(text, 'café — ñ — 日本語');
});

test('truncates very long documents', async () => {
  const { text, truncated } = await extractText(file('big.txt', Buffer.from('a'.repeat(MAX_DOCUMENT_CHARS + 500))));
  assert.equal(text.length, MAX_DOCUMENT_CHARS);
  assert.equal(truncated, true);
});

test('rejects a fake PDF (wrong content)', () => {
  assert.throws(() => validateDocument(file('fake.pdf', Buffer.from('not a pdf'))), /not a valid PDF/);
});

test('rejects binary content disguised as TXT', () => {
  assert.throws(() => validateDocument(file('bin.txt', PNG_BYTES)), /readable UTF-8/);
});

test('rejects empty documents', () => {
  assert.throws(() => validateDocument(file('e.txt', Buffer.alloc(0))), /empty/);
});

test('rejects unsupported document extensions', () => {
  assert.throws(() => validateDocument(file('a.docx', Buffer.from('x'))), FileValidationError);
});

test('whitespace-only TXT is reported as having no text', async () => {
  await assert.rejects(extractText(file('blank.txt', Buffer.from('   \n\n  '))), (e) => e.status === 422);
});

test('PDF without text (scanned) gives a clear 422 error', async () => {
  await assert.rejects(extractText(file('scan.pdf', BLANK_PDF)), (e) => {
    assert.equal(e.status, 422);
    assert.match(e.message, /No text found/);
    return true;
  });
});

test('corrupted PDF gives a friendly 422 error', async () => {
  const broken = Buffer.from('%PDF-1.4\n garbage garbage');
  await assert.rejects(extractText(file('broken.pdf', broken)), (e) => {
    assert.ok(e instanceof FileValidationError);
    assert.equal(e.status, 422);
    return true;
  });
});

test('readImageAsBase64 uses the sniffed type, not the extension', () => {
  const img = readImageAsBase64(file('photo.png', JPEG_BYTES));
  assert.equal(img.mimeType, 'image/jpeg');
  assert.equal(img.data, JPEG_BYTES.toString('base64'));
});

test('rejects a text file renamed to .png', () => {
  assert.throws(() => validateImage(file('x.png', Buffer.from('hello'))), /not a valid/);
});

test('rejects unsupported image extensions', () => {
  assert.throws(() => validateImage(file('x.gif', Buffer.from('GIF89a'))), /Unsupported image/);
});
