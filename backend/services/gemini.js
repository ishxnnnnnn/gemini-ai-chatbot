import { GoogleGenerativeAI } from '@google/generative-ai';

export const GEMINI_MODELS = [
  'gemini-flash-latest',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
];

const REQUEST_TIMEOUT_MS = 60_000;

export function isMissingOrPlaceholderApiKey(apiKey) {
  if (typeof apiKey !== 'string') return true;
  const normalized = apiKey.trim().toLowerCase();
  return (
    normalized === '' ||
    normalized.includes('your_gemini_api_key') ||
    normalized.includes('placeholder') ||
    normalized.startsWith('your_') ||
    normalized === 'changeme'
  );
}

function statusOf(error) {
  if (typeof error?.status === 'number') return error.status;
  const match = /\[(\d{3})[^\]]*\]/.exec(error?.message || '');
  return match ? Number(match[1]) : undefined;
}

/** Errors where trying another model (or later) may succeed. */
export function isRetryableModelError(error) {
  const status = statusOf(error);
  const message = error?.message || '';
  return (
    status === 429 ||
    status === 500 ||
    status === 503 ||
    status === 404 || // model name not available for this key/region
    /quota exceeded|high demand|overloaded|timed out|fetch failed/i.test(message)
  );
}

export function isApiKeyError(error) {
  const status = statusOf(error);
  const message = error?.message || '';
  return /API key not valid|API_KEY_INVALID|permission denied.*api key/i.test(message) ||
    ((status === 400 || status === 401 || status === 403) && /api key/i.test(message));
}

/** Map an error to a safe HTTP status + message for the client. */
export function toClientError(error) {
  const status = statusOf(error);
  const message = error?.message || '';

  if (isApiKeyError(error)) {
    return {
      status: 401,
      error: 'Gemini API key is missing or invalid. Set a valid GEMINI_API_KEY in backend/.env and restart the backend.',
    };
  }

  if (status === 429 || /quota exceeded/i.test(message)) {
    const retryMatch = /retry in ([\d.]+s)/i.exec(message);
    const retryText = retryMatch ? ` Please retry in ${retryMatch[1]}.` : ' Please try again later.';
    return { status: 429, error: `Gemini quota or rate limit was reached.${retryText}` };
  }

  if (status === 503 || /high demand|overloaded/i.test(message)) {
    return { status: 503, error: 'Gemini is temporarily busy. Please try again in a moment.' };
  }

  if (/SAFETY|blocked/i.test(message)) {
    return { status: 422, error: 'Gemini declined to answer this request for safety reasons. Try rephrasing.' };
  }

  if (/timed out/i.test(message)) {
    return { status: 504, error: 'Gemini took too long to respond. Please try again.' };
  }

  return { status: 502, error: 'Failed to generate a response. Please try again.' };
}

/**
 * Create a generate function that tries each model in order, moving on
 * only for retryable errors.
 * `request` is { systemInstruction, contents } in Gemini format.
 */
export function createGeminiGenerator({ apiKey, models = GEMINI_MODELS, client } = {}) {
  const genAI = client ?? new GoogleGenerativeAI(apiKey);

  return async function generate(request) {
    let lastError;
    for (const modelName of models) {
      try {
        const model = genAI.getGenerativeModel(
          { model: modelName, systemInstruction: request.systemInstruction },
          { timeout: REQUEST_TIMEOUT_MS },
        );
        const result = await model.generateContent({ contents: request.contents });
        const text = result.response.text();
        if (!text || !text.trim()) {
          throw new Error('Gemini returned an empty response (possibly blocked)');
        }
        return { text, model: modelName };
      } catch (error) {
        lastError = error;
        console.error(`Gemini model ${modelName} failed: ${error.message}`);
        if (!isRetryableModelError(error)) throw error;
      }
    }
    throw lastError ?? new Error('No Gemini models configured');
  };
}
