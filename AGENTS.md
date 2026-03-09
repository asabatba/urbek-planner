# AGENTS.md

## Purpose

This project is an Urbek layout planner with:

- a React + Vite frontend in `src/`
- a Go HTTP server in `cmd/server` and `internal/server`
- the active optimizer implementation in Go under `internal/optimizer`, with frontend-facing definitions and types under `src/optimizer`

Agents should preserve backend/frontend payload compatibility. If a TypeScript optimizer path is reintroduced, preserve behavioral parity unless the task explicitly allows divergence.

## Repository map

- `src/optimizer/`
  - Frontend optimizer UI in `UrbekOptimizer.tsx`
  - Frontend definitions and types in files such as `defs.ts`, `types.ts`, and `view-model.ts`
- `internal/optimizer/`
  - Go optimizer implementation and parity tests
- `internal/server/`
  - Backend HTTP handler layer used by the local server
- `cmd/server/main.go`
  - Server entrypoint, serving the built frontend from `dist`
- `scripts/`
  - Project helper scripts, including frontend and backend test runners

## Working rules

- Read the existing implementation before changing optimizer behavior. The current search and scoring logic lives in `internal/optimizer`.
- If you change placement, activation, scoring, footprints, requirements, roads, stabilization, or result payload semantics, inspect both `internal/optimizer` and the frontend definitions/types in `src/optimizer`.
- Prefer small, local changes. The frontend is mostly straightforward React with inline styles; preserve that style unless the task asks for broader refactoring.
- Keep JSON building definition shapes aligned across Go structs and TypeScript types.
- Treat building `requirements` as strict placement prerequisites: a building that does not satisfy them is not valid on the grid and should be rejected or removed, not merely marked inactive.
- Keep incremental stabilization honest: local mutations must revalidate the full affected dependency neighborhood, not just the edited footprint.
- Avoid introducing new dependencies unless the task justifies them.

## Build and run

- Install dependencies: `pnpm install`
- Start the full dev environment: `npm run dev`
- Start only the frontend: `npm run dev:client`
- Start only the backend: `npm run dev:server`
- Build everything: `npm run build`
- Build frontend only: `npm run build:client`
- Build backend only: `npm run build:server`

Notes:

- `npm run dev` starts the Go server on port `8080` and Vite on `127.0.0.1:5173`.
- The production server serves files from `dist`, so frontend-serving changes should be validated with a build when relevant.

## Tests and verification

- Run all tests: `npm run test`
- Run frontend tests only: `npm run test:frontend`
- Run backend tests only: `npm run test:backend`
- Run Go tests directly if needed: `go test ./...`

Backend test notes:

- `scripts/test-backend.ps1` sets `GOCACHE` into `.codex-tmp/go-build` before running `go test ./...`.
- `internal/optimizer/optimizer_test.go` contains parity-style fixtures with expected scores, logs, and result hashes for default definitions. If optimizer behavior changes intentionally, update those expectations deliberately rather than weakening the test.
- The optimizer suite includes frontend-style regressions, including the case where enabling an optional branch such as `tenant_farmer -> landlord_house` must not reduce the best score versus running without that branch.

## Optimizer-specific guidance

- `internal/optimizer/optimizer.go` is the main Go reference for normalization, preparation, placement, stabilization, scoring, and phased search.
- Default building definitions live in `src/optimizer/defs.ts`; backend parity fixtures also use embedded test data in `internal/optimizer/testdata`.
- `Result.Score` currently means total net food for the primary resource, not per-tile efficiency.
- `Run` currently evaluates multiple deterministic strategy subsets derived from the requirement graph and may prepend a `Strategy: ...` log line when an alternate subset wins.
- The current optimizer is deterministic and tests rely on deterministic logs and hashes. Avoid randomized logic unless the task explicitly requires it.
- When changing optimizer behavior, verify at minimum:
  - backend tests pass
  - frontend types still match the returned payload shape
  - any intentional parity changes are reflected in fixtures or snapshots

## Editing guidance

- Prefer `rg` for search.
- Prefer targeted edits over broad rewrites.
- Preserve existing naming and file organization unless there is a clear reason to restructure.
- Do not remove user changes you did not make.
- If a task touches API payloads between frontend and backend, verify both sides together in the same change.

## Good defaults for agents

- For UI-only changes, inspect `src/optimizer/UrbekOptimizer.tsx`, related components, and `src/optimizer/view-model.ts`.
- For server/API issues, inspect `cmd/server/main.go` and `internal/server`.
- For optimizer bugs or feature work, inspect both `internal/optimizer` and `src/optimizer` before editing.
- After non-trivial changes, run the narrowest relevant test first, then broader verification if needed.
