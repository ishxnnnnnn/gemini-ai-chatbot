# Gemini AI Chatbot

A full-stack AI chat app built with **React + Vite** and **Node.js + Express**, powered by Google Gemini. It supports natural conversation with memory, question answering over uploaded PDF/TXT documents, and image understanding.

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=111)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=fff)
![Express](https://img.shields.io/badge/Express-4-111?logo=express&logoColor=fff)
![Gemini](https://img.shields.io/badge/Gemini_API-Google-4285F4?logo=google&logoColor=fff)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-3-38BDF8?logo=tailwindcss&logoColor=fff)

## Features

- **Conversation memory**: each chat sends its recent history to Gemini as real multi-turn context (user and model turns), bounded by message count and size.
- **Document Q&A**: upload a PDF or TXT file and ask questions about it. The document stays attached to the chat for follow-up questions.
- **Image understanding**: upload a PNG, JPG or WEBP image and ask about it.
- **Multiple chats**: create, switch between, and delete chats. Chats are saved in the browser (localStorage).
- **Model fallback**: if a Gemini model is busy, rate-limited or unavailable, the backend tries the next model.
- **Safe uploads**: files are validated by extension *and* content (magic bytes), limited to 10 MB, and kept in memory only, never written to disk.
- **Hardening**: per-IP rate limiting, security headers, optional CORS allow-list, request size limits, and error messages that never leak internals.
- **Automatic cleanup**: server-side chat sessions expire after 2 hours idle, and the number of sessions is capped.
- **Mobile friendly**: slide-out chat drawer, safe-area padding, and a dynamic viewport height that handles mobile browser toolbars.

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | React 18, Vite, Tailwind CSS, Axios, React Markdown, Lucide React |
| Backend | Node.js, Express, Multer, pdf-parse, dotenv |
| AI | Google Gemini via `@google/generative-ai` |
| Tests | `node:test` (backend), Vitest + Testing Library (frontend) |

## Project structure

```text
├── backend/
│   ├── app.js                  # Express app factory (used by server and tests)
│   ├── server.js               # Entry point: loads .env, starts the server
│   ├── controllers/chatController.js
│   ├── middleware/security.js  # Security headers, rate limiter, CORS options
│   ├── routes/chatRoutes.js    # Upload handling (multer, in-memory)
│   ├── services/chatStore.js   # Bounded in-memory sessions with TTL cleanup
│   ├── services/gemini.js      # Model fallback and error mapping
│   ├── utils/fileProcessor.js  # File validation and PDF/TXT extraction
│   └── test/                   # Backend tests and fixtures
└── frontend/
    └── src/
        ├── App.jsx
        ├── components/         # Sidebar, ChatWindow, ChatInput, MessageBubble
        ├── lib/chats.js        # Persistence and client-side file checks
        ├── services/api.js
        └── test/               # Frontend tests
```

## Getting started

### Requirements

- Node.js 18.18 or newer
- A Gemini API key from [Google AI Studio](https://aistudio.google.com/app/apikey)

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env   # then put your key in GEMINI_API_KEY
npm run dev
```

The API runs at `http://localhost:5050`.

### 2. Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The Vite dev server proxies `/api` to the backend.

## Running tests

```bash
cd backend && npm test
cd frontend && npm test
```

The backend tests use a fake Gemini client, so they need no API key or network access.

## Environment variables

### Backend (`backend/.env`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Yes | | Google Gemini API key |
| `PORT` | No | `5050` | Port for the API |
| `CORS_ORIGINS` | No | allow all | Comma-separated list of allowed frontend origins |
| `CHAT_RATE_LIMIT` | No | `20` | Chat requests per minute per IP |
| `API_RATE_LIMIT` | No | `120` | All API requests per minute per IP |
| `TRUST_PROXY` | No | | Set to `1` behind a reverse proxy (Render, NGINX) so rate limiting sees real client IPs |
| `APP_TIMEZONE` | No | `Asia/Kolkata` | Timezone of the current date/time given to the model |

### Frontend

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_API_URL` | No | Backend URL for deployed builds. Leave empty locally to use the Vite proxy. |

## API

### `GET /api/health`

```json
{ "status": "ok", "geminiConfigured": true }
```

### `POST /api/chat` (multipart/form-data)

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `chatId` | string | Yes | 1–64 characters: letters, digits, `_` or `-` |
| `message` | string | Yes | Up to 8,000 characters |
| `document` | file | No | PDF or TXT, max 10 MB |
| `image` | file | No | PNG, JPG or WEBP, max 10 MB |

```json
{
  "response": "Here is a summary of the document...",
  "hasDocument": true,
  "documentName": "report.pdf",
  "documentTruncated": false,
  "hasImage": false
}
```

Errors are returned as `{ "error": "message" }` with a matching status code (400, 401, 413, 422, 429, 502, 503, 504).

### `POST /api/chat/reset` (JSON)

```json
{ "chatId": "chat-123" }
```

## Deployment

**Frontend (Vercel):** import the repository, set the root directory to `frontend`, add `VITE_API_URL` with your backend URL, and deploy.

**Backend (Render or any Node host):** set the root directory to `backend`, build with `npm install`, start with `npm start`, and set `GEMINI_API_KEY`, `CORS_ORIGINS` (your frontend URL) and `TRUST_PROXY=1`.

## Limitations

- Server-side chat memory is in-process. It resets when the backend restarts, and rate limits are per instance. Use a shared store such as Redis if you run several instances.
- Scanned (image-only) PDFs have no extractable text. Upload a text-based PDF or a TXT file instead.
- Long documents are truncated to the first 30,000 characters.
