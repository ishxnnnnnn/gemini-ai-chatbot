import path from 'path';
// Import the library entry directly: the package's index.js runs a debug
// block that reads a bundled test PDF when it thinks it is the main module,
// which breaks under some ES-module loaders.
import pdfParse from 'pdf-parse/lib/pdf-parse.js';

export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
export const MAX_DOCUMENT_CHARS = 30_000;

export class FileValidationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'FileValidationError';
    this.status = status;
  }
}

const DOCUMENT_TYPES = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
};

const IMAGE_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

/** Detect the real type of a buffer from its leading bytes. */
export function sniffMimeType(buffer) {
  if (!buffer || buffer.length < 4) return null;
  if (buffer.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buffer[0] === 0x89 && buffer.subarray(1, 4).toString('latin1') === 'PNG') return 'image/png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buffer.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function looksLikeText(buffer) {
  const sample = buffer.subarray(0, 8192);
  if (sample.includes(0)) return false; // NUL bytes mean binary
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sample.length < buffer.length ? trimPartialUtf8(sample) : sample);
    return true;
  } catch {
    return false;
  }
}

// Avoid rejecting a valid UTF-8 file whose sample cuts a multi-byte char.
function trimPartialUtf8(buf) {
  let end = buf.length;
  for (let i = 1; i <= 3 && end - i >= 0; i += 1) {
    const byte = buf[end - i];
    if ((byte & 0xc0) === 0xc0) return buf.subarray(0, end - i); // lead byte
    if ((byte & 0x80) === 0) break; // ASCII
  }
  return buf;
}

function extOf(file) {
  return path.extname(file?.originalname || '').toLowerCase();
}

/** Validate an uploaded document (PDF/TXT) by extension AND content. */
export function validateDocument(file) {
  const ext = extOf(file);
  const expected = DOCUMENT_TYPES[ext];
  if (!expected) {
    throw new FileValidationError('Unsupported document type. Upload a PDF or TXT file.');
  }
  if (!file.buffer || file.buffer.length === 0) {
    throw new FileValidationError('The uploaded document is empty.');
  }
  if (expected === 'application/pdf' && sniffMimeType(file.buffer) !== 'application/pdf') {
    throw new FileValidationError('That file is not a valid PDF.');
  }
  if (expected === 'text/plain' && !looksLikeText(file.buffer)) {
    throw new FileValidationError('That TXT file does not contain readable UTF-8 text.');
  }
  return expected;
}

/** Validate an uploaded image by extension AND content. Returns the real mime type. */
export function validateImage(file) {
  const ext = extOf(file);
  if (!IMAGE_TYPES[ext]) {
    throw new FileValidationError('Unsupported image type. Upload a PNG, JPG or WEBP image.');
  }
  if (!file.buffer || file.buffer.length === 0) {
    throw new FileValidationError('The uploaded image is empty.');
  }
  const sniffed = sniffMimeType(file.buffer);
  if (!sniffed || !sniffed.startsWith('image/')) {
    throw new FileValidationError('That file is not a valid PNG, JPG or WEBP image.');
  }
  return sniffed;
}

function normalizeText(text) {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extract text from a validated document held in memory.
 * Returns { text, truncated }.
 */
export async function extractText(file) {
  const type = validateDocument(file);
  let text;

  if (type === 'text/plain') {
    text = file.buffer.toString('utf-8');
  } else {
    try {
      const data = await pdfParse(file.buffer);
      text = data.text || '';
    } catch {
      throw new FileValidationError('Could not read that PDF. It may be corrupted or password-protected.', 422);
    }
  }

  text = normalizeText(text);
  if (!text) {
    throw new FileValidationError(
      type === 'application/pdf'
        ? 'No text found in that PDF. It may be a scanned image; try a text-based PDF or a TXT file.'
        : 'The uploaded document has no text.',
      422,
    );
  }

  const truncated = text.length > MAX_DOCUMENT_CHARS;
  return { text: truncated ? text.slice(0, MAX_DOCUMENT_CHARS) : text, truncated };
}

/** Convert a validated image to Gemini inline data. */
export function readImageAsBase64(file) {
  const mimeType = validateImage(file);
  return { data: file.buffer.toString('base64'), mimeType };
}
