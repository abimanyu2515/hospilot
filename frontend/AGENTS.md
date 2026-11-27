<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## ClearClaim frontend

- `src/app/(workspace)/layout.tsx` provides the shared navigation, claims provider, content frame, and demo footer. Standalone routes such as `/copilot` provide their own layout and reuse the shared navigation.
- Use `src/lib/api.ts` for typed requests to the authenticated FastAPI API. Use Clerk session tokens; do not connect the browser to the database or Storage.
- `ClaimsProvider` joins API claim summaries with synthetic details from `src/lib/demo/records.ts`. Keep API types in sync with `backend/app/schemas.py`.
- Use shared components under `src/components/`. Keep evidence, automated findings, and reviewer decisions visually distinct with `KindLabel`.
- Tailwind CSS v4 tokens live in `src/app/globals.css`. Follow `design.md` for layout, writing, responsive behavior, and accessibility.
- Run `npm run dev`, `npm run lint`, `npm run typecheck`, and `npm run build` from this workspace.
