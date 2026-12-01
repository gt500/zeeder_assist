# Zeeder Assist

Manual lead capture for sales agents: walk-ins, events, inbound calls and other assisted sources that do not come through the Hailey QR flow. Mobile-first web app (no app store), multi-tenant, usable by any business.

Standalone by design: it does not change Hailey, the QR flow or live lead handling. Saved leads can optionally be pushed to Zeeder Leads (OVG Web) and on to Zeeder Engage, per tenant.

## Status
- [x] Core schema and access rules (`supabase/migrations`); applied to Supabase project `zeeder-assist` (gt500, eu-west-1)
- [ ] Capture form (mobile), duplicate warning, consent ticks
- [ ] Manager lead list, filters, CSV export, dashboard counts
- [ ] Admin: users, branches, dropdown lists
- [ ] Optional push to Zeeder Leads / Engage
- [ ] Training page and test data

## Design rules
- **Roles:** agent (own leads), manager (whole tenant, export, reassign), admin (manager plus users and settings).
- **Two separate consents.** POPIA consent (store the lead and follow up) is required to save. "Contact me on WhatsApp" is a separate optional tick; only leads with it may be pushed to Engage.
- **Per-tenant settings:** interest label and list (models, treatments, products), source and outcome lists with "Other: please specify", trade-in field on or off, privacy policy link and version. New tenants start from a preset (`dealership`, `general`).
- **Manual leads are tagged** `capture_method = manual` plus a lane tag (for example "Manual - Walk-in") so reports separate them from QR/AI leads.
- **Duplicates** are warned about (cell number normalised to E.164, email case-insensitive), never blocked; an agent can link a new lead to the original.
- **Audit log** records create, update, reassign and export. No lead is deleted through the app.
- Manual capture never triggers a call or SMS to the lead.

## Database
Supabase (Postgres) with row level security on every table. Migrations are applied in filename order. `apply_preset` is for platform tooling only (service role); the app cannot call it.
