# Service360 — Asset / PPE localStorage removal audit

**Date:** 2026-12-01  
**Scope:** Asset Register + PPE Management business data persistence

## Summary

Custom categories for Asset Register and PPE Management are now stored in PostgreSQL (`asset_categories`, `ppe_categories`). Category CRUD goes through authorised API endpoints. The Asset Register no longer writes an authoritative snapshot to `asset-register-local`.

## Database

| Table | Purpose |
|-------|---------|
| `asset_categories` | Central asset category list (name, company_id, organisation_id, soft-delete) |
| `ppe_categories` | Central PPE category list (same shape) |
| `assets.category_id` | FK-style link (nullable INT) to `asset_categories.id` |
| `ppe_items.category_id` | FK-style link (nullable INT) to `ppe_categories.id` |

Free-text `assets.category` / `ppe_items.category` remain for display and migration. Schema patch seeds defaults and backfills from existing free-text values.

`organisation_id` is reserved (nullable) until a multi-org column model exists; current shared lists use `company_id IS NULL` (subscriber-wide).

## API

| Method | Path |
|--------|------|
| GET | `/v1/assets/categories` |
| POST | `/v1/assets/categories` |
| PATCH | `/v1/assets/categories/:id` |
| DELETE | `/v1/assets/categories/:id` |
| GET | `/v1/ppe/categories` |
| POST | `/v1/ppe/categories` |
| PATCH | `/v1/ppe/categories/:id` |
| DELETE | `/v1/ppe/categories/:id` |

Rename permanently updates matching asset/PPE item category text in PostgreSQL. Delete is blocked while items still use the category (`CAN_NOT_DELETED`).

## localStorage key audit (Asset / PPE focus)

| Key | Former purpose | Final storage | Status |
|-----|----------------|---------------|--------|
| `asset-categories-list` | Custom + merged asset category names | PostgreSQL `asset_categories` | **Migrated / removed from app writes** |
| `asset-register-local` | Offline/local register snapshot (assets, ops) | PostgreSQL via live APIs only | **Removed as write target; not used as load source** |
| `ppe-categories-list` | PPE category names | PostgreSQL `ppe_categories` | **Migrated / removed from app writes** |
| `ppe-custom-categories` | Legacy PPE custom categories | PostgreSQL `ppe_categories` | **Legacy key unused; no longer read/written** |

## Other localStorage still present (non-category; not migrated in this change)

| Key | Purpose | Recommendation |
|-----|---------|----------------|
| `profile` / `id_token` / `rf_token` / `settings` / `userId` / `signin` / `permissions*` | Auth session | Keep in browser (session), not business register data |
| Color mode / PWA dismiss keys | UI preference | Keep in localStorage |
| `consumable-categories-list` | Consumables categories (same anti-pattern) | **Still localStorage — follow-up required** |

## Asset snapshot investigation

- Boot path already loaded live API data (`/v1/assets`, `/v1/assets/bootstrap`) and set `mode: 'live'`.
- `asset-register-local` was still **written** on many mutations as a shadow cache.
- Those writes are removed. Failed API loads show empty/live UI without substituting a local authoritative snapshot.

## Persistence verification checklist (modules)

| Feature | Asset | PPE |
|---------|-------|-----|
| Register records | PostgreSQL | PostgreSQL |
| Categories | PostgreSQL (new) | PostgreSQL (new) |
| Allocations | PostgreSQL | PostgreSQL |
| Inspections | PostgreSQL | PostgreSQL |
| Maintenance | PostgreSQL | N/A |
| Movements | PostgreSQL | PostgreSQL |
| Lifecycle | PostgreSQL | N/A |

## Deploy notes

- Use fast deploy (`PUSH-CHANGED` / `deploy-changed.ps1`) for **api** then **admin**.
- Do **not** rebuild Docker on EC2.
- Schema patch runs on API start (`PostgresSchemaPatchService.ensureAssetAndPpeCategoryTables`).

## Follow-up

1. Migrate Consumables `consumable-categories-list` the same way.
2. Optionally hard-delete obsolete localStorage keys on first successful category API load.
3. Wire `organisation_id` when multi-subscriber tenancy columns exist.
