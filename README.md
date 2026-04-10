# Urbek Planner v3

Browser-based Urbek layout planner and deterministic optimizer built with React, Vite, and a frontend web worker.

## Development

Install dependencies:

```bash
pnpm install
```

Start the local dev server on `127.0.0.1:5173`:

```bash
npm run dev
```

Run checks:

```bash
npm run typecheck
npm run test
npm run check
```

Create a production build:

```bash
npm run build
```

## Project Layout

- `src/` React frontend entrypoint and UI
- `src/optimizer/` optimizer UI, definitions, types, and view models
- `src/optimizer/worker/` deterministic optimizer and worker runtime
- `public/` static site assets such as manifest, robots, and sitemap
- `scripts/` helper scripts, including frontend test execution

## Deployment

The app is built as a static frontend and served with Caddy.

- Build stage: `node:24-alpine` with `pnpm`
- Runtime stage: `caddy:2-alpine`
- Output: `dist/` served from `/srv`
