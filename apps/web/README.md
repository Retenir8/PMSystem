# PMSystem Web

This folder contains the PMSystem web frontend built with React, TypeScript, and Vite.

## Commands

```bash
pnpm install
pnpm dev
pnpm build
pnpm lint
pnpm typecheck
```

## Structure

- `src/`: application source code
- `public/`: static assets
- `vite.config.ts`: Vite configuration
- `tsconfig*.json`: TypeScript configuration

Run all frontend commands from this folder instead of the repository root.

## API

The web app now calls the FastAPI backend by default.

```bash
VITE_API_BASE_URL=/api
VITE_MOCK_ENABLED=false
```

During local development, Vite proxies `/api` and `/static` to `http://127.0.0.1:8000`.
Set `VITE_MOCK_ENABLED=true` only when you need to preview the old frontend mock data without a backend.
