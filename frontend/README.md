# ClearClaim frontend

The Next.js reviewer workspace for ClearClaim. It uses synthetic demo claims and
the authenticated backend API. The browser does not connect to Supabase directly.

## Run locally

From the repository root, install the frontend dependencies and configure Clerk:

```powershell
cd frontend
npm install
npx -y clerk@latest init
npm run dev
```

In another terminal, start the backend from `backend/`. Follow the setup guide in
the [root README](../README.md) for Supabase, Clerk, storage, and the optional AI
provider. `frontend/.env.example` lists the frontend API URL if you configure the
frontend by hand.

Open `http://localhost:3000`. Sign in with a development account, then choose
**Start a two minute walkthrough** from the AI copilot page to try a synthetic
claim with cited evidence. Never upload real patient records.

## Checks

```powershell
npm run lint
npm run typecheck
npm run build
```
