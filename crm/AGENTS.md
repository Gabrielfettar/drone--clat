# Drone Éclat CRM — notes for agents

- Lives in `crm/` of the site repo (Gabrielfettar/drone--clat); Railway service with Root Directory `crm`. The dialer is in `../dialer`.
- Stack: Next.js 15 (App Router), Prisma 5 / PostgreSQL, Auth.js credentials, Tailwind + Radix.
- Verify before pushing: `npx tsc --noEmit --incremental false`, `npm test`, `npm run build` (prisma needs any `DATABASE_URL` value to generate).
- Startup (`railway.json`): `scripts/db-sync.mjs` (prisma db push, stops on destructive changes) then `db:seed:if-empty` (accounts from `ADMIN_*` / `TEAM_*` env only — public repo, never hardcode credentials).
- Business context and content rules: `src/lib/business.ts` (`businessContext()` goes into every Claude prompt). Never write "certifié DGAC", never call biocides ecological/natural, 10 % VAT only for homes older than 2 years.
- Pricing grid in `src/lib/deal-value.ts`: two tiers + minimum, env only (`PRICE_M2_SMALL`, `PRICE_M2_LARGE`, `PRICE_LARGE_FROM_M2`, `PRICE_MINIMUM`); no hardcoded prices (grid pending a competitor study). No rate or no surface → not priced.
- Inbound site requests: `POST /api/inbound/devis` (header `x-inbound-secret` = `CRM_INBOUND_SECRET`) and the Sheet poll, both through `ingestWebsiteLead()` in `src/lib/lead-ingest.ts` (idempotent on quoteRef, then email/phone).
- Chantiers: model `Intervention`, logic in `src/lib/interventions.ts` (status side effects, Google Calendar sync on the pilot's calendar), UI under `/interventions`.
- Scheduler: `src/instrumentation.ts` → `runOutreachCycle()` (`src/lib/scheduler.ts`) every 10 min, guarded by `SchedulerLease`; `OUTREACH_SCHEDULER=off` disables it.
- CRM ↔ dialer: HMAC in `src/lib/dialer-link.ts`; `CRM_DIALER_SECRET` here = `CRM_LINK_SECRET` in the dialer.
- Server Components must not pass event handlers to elements; use a small client component.
- Field teams: role `FIELD` is restricted by `src/middleware.ts` to `/mes-chantiers` and `/api/my/*` (group `src/app/(field)`); profiles managed in `/team` (`src/lib/team.ts`, API `/api/team`). An intervention has a responsible `pilotId` plus `crew` (m2m); `assignedTo(userId)` scopes field queries. Field users never see amounts.
- Auth uses `trustHost: true` (Railway proxy).
- Quotes (devis): models `Quote` / `QuoteLine` (amounts in cents), logic in `src/lib/quotes.ts` (numbering DEV-YYYY-NNNN, send blockers, accept → intervention), pure maths in `src/lib/quote-math.ts` (tested), PDF in `src/lib/quote-pdf.ts` (pdf-lib + DejaVu), email in `src/lib/quote-email.ts` (sent through a connected mailbox). UI `/quotes`, `/quotes/[id]`; public client page `/devis/[token]` and `/api/public/quotes/*` (public in middleware). Legal identity comes only from `COMPANY_*` env: never hardcode it. A sent quote is frozen: changes go through « Nouvelle version ».

- Automations: registry in `src/lib/automation-rules.ts` (pure, tested), toggles + run log in `src/lib/automations.ts` (IntegrationState `automations`, AuditLog action `automation.run`), UI `/automations` (toggle = `settings.write`). Any new automatic side effect must be added to the registry and guarded with `isAutomationOn(id)`; scheduler steps are matched by `step`. Locked rules (inbox sync) cannot be disabled.
- Meta ads: source `META_ADS`. Site requests are classified by `websiteSource()` (`src/lib/meta-leads.ts`, tested) from the site's acquisition / utm_source. Lead Ads instant forms arrive on `POST /api/inbound/meta-leads` (signature `X-Hub-Signature-256` with `META_APP_SECRET`, GET verification with `META_VERIFY_TOKEN`), lead read from the Graph API with `META_PAGE_ACCESS_TOKEN`, then `ingestMetaLead()` (idempotent on quoteRef `META-<leadgen_id>`). Automation rule `meta.leads` (locked).
