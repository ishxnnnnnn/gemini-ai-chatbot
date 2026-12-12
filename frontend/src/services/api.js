import axios from 'axios';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const REQUEST_TIMEOUT_MS = 90_000;

const client = axios.create({ baseURL: API_BASE, timeout: REQUEST_TIMEOUT_MS });

/** Turn any request failure into a user-friendly message. */
export function describeError(error) {
  const serverMessage = error?.response?.data?.error;
  if (serverMessage) return serverMessage;
  if (error?.code === 'ECONNABORTED') return 'The request timed out. Please try again.';
  if (error?.code === 'ERR_CANCELED') return 'Request cancelled.';
  if (error?.request && !error?.response) {
    return 'Could not reach the server. Make sure the backend is running and try again.';
  }
  return 'Something went wrong. Please try again.';
}

/**
 * Send a chat message with optional file uploads.
 * Uses FormData to support multipart uploads.
 */
export async function sendMessage({ chatId, message, document, image, signal }) {
  const formData = new FormData();
  formData.append('chatId', chatId);
  formData.append('message', message);
  if (document) formData.append('document', document);
  if (image) formData.append('image', image);

  // Let the browser set the multipart boundary.
  const response = await client.post('/api/chat', formData, { signal });
  return response.data;
}

/** Forget a chat's server-side context. Failures are ignored. */
export async function resetChat(chatId) {
  try {
    const response = await client.post('/api/chat/reset', { chatId });
    return response.data;
  } catch {
    return { success: false };
  }
}
