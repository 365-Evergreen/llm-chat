# LLM Chat Application

A chat application powered by **Cloudflare Workers AI** with a **React + Vite + TypeScript** frontend, **D1** for chat history persistence, and **R2** for file uploads.

## Features

- 💬 React chat interface with streaming responses (SSE)
- 🧠 Powered by Cloudflare Workers AI LLMs
- 💾 Chat history persistence with Cloudflare D1
- 📎 File uploads stored in Cloudflare R2
- ⚡ Built with Vite, React 19, and TypeScript
- 📱 Responsive design for mobile and desktop
- 🔎 Built-in Observability logging

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│  React + Vite Frontend (client/)                        │
│  - Chat UI with streaming (useChat hook)                │
│  - Message list, input components                       │
└─────────────────────┬───────────────────────────────────┘
                      │ HTTP / API
┌─────────────────────▼───────────────────────────────────┐
│  Cloudflare Worker (src/index.ts)                       │
│  - /api/chat          → Workers AI (streaming SSE)      │
│  - /api/sessions      → D1 (chat history CRUD)          │
│  - /api/upload        → R2 (file uploads)               │
│  - /api/files         → R2 (list/download files)        │
│  - /*                 → Static assets (Vite build)      │
└─────────────────────┬───────────────────────────────────┘
                      │
         ┌────────────┼────────────┐
         ▼            ▼            ▼
       Workers AI    D1          R2
```

## Project Structure

```
/
├── client/                  # React + Vite frontend
│   ├── src/
│   │   ├── components/      # React components
│   │   │   ├── ChatInput.tsx
│   │   │   ├── ChatMessage.tsx
│   │   │   └── MessageList.tsx
│   │   ├── hooks/
│   │   │   └── useChat.ts   # Chat state + SSE streaming
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   ├── styles.css
│   │   └── types.ts
│   ├── index.html
│   ├── tsconfig.json
│   └── vite.config.ts       # Builds to ../public
├── public/                  # Vite build output (served as assets)
├── src/
│   ├── index.ts             # Worker entry point + API routes
│   └── types.ts             # Shared type definitions
├── migrations/
│   └── 0001_init.sql        # D1 schema for chat sessions/messages
├── wrangler.jsonc           # Worker configuration + bindings
├── tsconfig.json            # Worker TypeScript config
└── package.json
```

## API Routes

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/chat` | Streaming AI chat (SSE) |
| GET | `/api/sessions` | List chat sessions from D1 |
| POST | `/api/sessions` | Create a new chat session |
| GET | `/api/sessions/:id/messages` | List messages in a session |
| POST | `/api/sessions/:id/messages` | Add a message to a session |
| DELETE | `/api/sessions/:id` | Delete a session and its messages |
| POST | `/api/upload` | Upload a file to R2 (multipart form) |
| GET | `/api/files` | List files in R2 |
| GET | `/api/files/:key` | Download a file from R2 |

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18+)
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/install-and-update/)
- A Cloudflare account with Workers AI, D1, and R2 access

### Installation

```bash
npm install
```

### Development

Run the Worker with the built frontend:

```bash
npm run dev
```

This builds the React app and starts Wrangler at http://localhost:8787.

For hot-reloading frontend development, run Vite and Wrangler separately:

```bash
# Terminal 1 — Worker API
npm run dev:worker

# Terminal 2 — Vite dev server (proxies /api to Worker)
npm run dev:client
```

Then open http://localhost:5173.

### Database Migrations

Apply D1 migrations locally:

```bash
npm run db:migrate
```

Apply to remote:

```bash
npm run db:migrate:remote
```

### Deployment

```bash
npm run deploy
```

This builds the frontend and deploys the Worker with all bindings.

## Customization

### Changing the AI Model

Update `MODEL_ID` in `src/index.ts`. See [Workers AI models](https://developers.cloudflare.com/workers-ai/models/).

### Changing the System Prompt

Update `SYSTEM_PROMPT` in `src/index.ts`.

### Styling

Modify CSS variables in `client/src/styles.css`.

## Resources

- [Cloudflare Workers Documentation](https://developers.cloudflare.com/workers/)
- [Cloudflare Workers AI Documentation](https://developers.cloudflare.com/workers-ai/)
- [Cloudflare D1 Documentation](https://developers.cloudflare.com/d1/)
- [Cloudflare R2 Documentation](https://developers.cloudflare.com/r2/)
- [Vite Documentation](https://vite.dev/)
- [React Documentation](https://react.dev/)
