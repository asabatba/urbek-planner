# AGENTS.md

## Purpose

This project is an Urbek layout planner with:

- a React + Vite frontend in `src/`
- a frontend optimizer implementation under `src/optimizer`, including the web worker runtime in `src/optimizer/worker`

## Repository map

- `src/optimizer/`
  - Frontend optimizer UI in `UrbekOptimizer.tsx`
  - Frontend definitions and types in files such as `defs.ts`, `types.ts`, and `view-model.ts`
- `scripts/`
  - Project helper scripts, including frontend tests

## Working rules

- Read the existing frontend worker implementation before changing optimizer behavior.
- If you change placement, activation, scoring, footprints, requirements, roads, stabilization, or result payload semantics, inspect the worker optimizer and the frontend definitions/types together.
- Prefer small, local changes. The frontend is mostly straightforward React with inline styles; preserve that style unless the task asks for broader refactoring.
- Treat building `requirements` as strict placement prerequisites: a building that does not satisfy them is not valid on the grid and should be rejected or removed, not merely marked inactive.
- Keep incremental stabilization honest: local mutations must revalidate the full affected dependency neighborhood, not just the edited footprint.
- Avoid introducing new dependencies unless the task justifies them.

## Build and run

- Install dependencies: `pnpm install`
- Start the frontend dev server: `npm run dev`
- Build the frontend: `npm run build`

Notes:

- `npm run dev` starts Vite on `127.0.0.1:5173`.
- Production deployment is a static build from `dist`.

## Tests and verification

- Run all tests: `npm run test`
- Run frontend tests only: `npm run test:frontend`

## Optimizer-specific guidance

- `src/optimizer/worker/optimizer.ts` is the optimizer reference for normalization, preparation, placement, stabilization, scoring, and phased search.
- Default building definitions live in `src/optimizer/defs.ts`.
- `Result.Score` currently means total net food for the primary resource, not per-tile efficiency.
- `Run` currently evaluates multiple deterministic strategy subsets derived from the requirement graph and may prepend a `Strategy: ...` log line when an alternate subset wins.
- The current optimizer is deterministic and tests rely on deterministic logs and hashes. Avoid randomized logic unless the task explicitly requires it.
- When changing optimizer behavior, verify at minimum:
  - frontend tests pass
  - frontend types still match the returned payload shape
  - any intentional parity changes are reflected in frontend fixtures or snapshots

## Editing guidance

- Prefer `rg` for search.
- Prefer targeted edits over broad rewrites.
- Preserve existing naming and file organization unless there is a clear reason to restructure.
- Do not remove user changes you did not make.

## Good defaults for agents

- For UI-only changes, inspect `src/optimizer/UrbekOptimizer.tsx`, related components, and `src/optimizer/view-model.ts`.
- For optimizer bugs or feature work, inspect `src/optimizer/worker/optimizer.ts` and the related frontend types before editing.
- After non-trivial changes, run the narrowest relevant test first, then broader verification if needed.
