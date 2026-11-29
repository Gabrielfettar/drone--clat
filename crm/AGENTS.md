# Drone Éclat CRM — notes for agents

- Lives in `crm/` of the site repo (Gabrielfettar/drone--clat); Railway service with Root Directory `crm`. The dialer is in `../dialer`.
- Stack: Next.js 15 (App Router), Prisma 5 / PostgreSQL, Auth.js credentials, Tailwind + Radix.
- Verify before pushing: `npx tsc --noEmit --incremental false`, `npm test`, `npm run build` (prisma needs any `DATABASE_URL` value to generate).
- Startup (`railway.json`): `scripts/db-sync.mjs` (prisma db push, stops on destructive changes) then `db:seed:if-empty` (accounts from `ADMIN_*` / `TEAM_*` env only — public repo, never hardcode credentials).
- Business context and content rules: `src/lib/business.ts` (`businessContext()` goes into every Claude prompt). Never write "certifié DGAC", never call biocides ecological/natural, 10 % VAT only for homes older than 2 years.
- Prices are never invented: `src/lib/deal-value.ts` returns 0 unless `PRICE_M2_*` env vars are set.
- Inbound site requests: `POST /api/inbound/devis` (header `x-inbound-secret` = `CRM_INBOUND_SECRET`) and the Sheet poll, both through `ingestWebsiteLead()` in `src/lib/lead-ingest.ts` (idempotent on quoteRef, then email/phone).
- Chantiers: model `Intervention`, logic in `src/lib/interventions.ts` (status side effects, Google Calendar sync on the pilot's calendar), UI under `/interventions`.
- Scheduler: `src/instrumentation.ts` → `runOutreachCycle()` (`src/lib/scheduler.ts`) every 10 min, guarded by `SchedulerLease`; `OUTREACH_SCHEDULER=off` disables it.
- CRM ↔ dialer: HMAC in `src/lib/dialer-link.ts`; `CRM_DIALER_SECRET` here = `CRM_LINK_SECRET` in the dialer.
- Server Components must not pass event handlers to elements; use a small client component.
