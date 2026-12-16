# Service360 — Database and Permanent Storage Audit (Phase 2)

**Status:** Planning inventory — implementation after Phase 1  
**Sources:** `SERVICE360_AUDIT.md`, codebase review  
**Rule:** Controlled versioned migrations; never delete/overwrite business records without approved purge flows.

---

## 1. Objectives

1. All permanent business records in **PostgreSQL**.
2. Browser storage only for non-sensitive UI preferences (and separately reviewed auth tokens).
3. Integrity: PKs, FKs, uniques, indexes, transactions, soft-delete/restore/purge, timestamps, attribution, audit where required.
4. Verify persistence across refresh, logout/login, and another device/browser.

---

## 2. Storage classification

### 2.1 Must move to PostgreSQL (Verified or Suspect)

| ID | Data | Current store | Already API-backed? | Action |
|----|------|---------------|---------------------|--------|
| DB-L1 | Consumable categories | `localStorage` `CONSUMABLE_CATEGORIES_KEY` | **No** (Verified) | New table or extend consumables schema; admin CRUD API |
| DB-L2 | Staff rating option labels | `localStorage` `staff-ratings-list-v2` | Ratings **values** on staff entity; **options** local (Verified) | Org-scoped lookup table or settings JSON |
| DB-L3 | Asset categories | Frontend defaults + API categories entity | **Mostly yes** — confirm no remaining local persist | Verify; remove any local fallback writes |
| DB-L4 | PPE categories | Same pattern as assets | **Mostly yes** | Verify |
| DB-L5 | Credential categories / compliance roles / role requirements | API + `staff-credentials` defaults seed | **Yes** (API) | Keep DB; remove unused frontend demo `data.ts` |
| DB-L6 | Report templates | TypeORM report-templates | **Yes** | No duplicate tables |
| DB-L7 | Service configuration | services / site items | **Yes** | Review completeness |
| DB-L8 | Organisation settings | settings entity (operator-wide today) | Partial | Phase 3 org-scoped settings |
| DB-L9 | Notification settings | Customer notification DTOs / settings | Partial | Phase 10 unify history in PG |

### 2.2 Permitted browser storage

| Allowed | Examples |
|---------|----------|
| Theme | Color mode |
| Layout | Sidebar collapsed, AG Grid column state |
| Ephemeral UI | Wizard step, dismiss flags (PWA) |
| Auth tokens | Review in Phase 1 (prefer httpOnly cookies long-term; document current localStorage JWT) |

**Never:** categories, roles, credentials, invoices, documents, business configuration.

---

## 3. Existing PostgreSQL surface (Verified entity inventory)

Representative domains already modelled (~80 entities): users, customers, customer_companies, staff, sites, site_items, tasks, user_tasks, tickets, messages, invoices, consumables (+ deliveries), assets (+ maintenance/inspection/allocation/movement/lifecycle), PPE (+ parallel), training, toolbox, staff-credentials, report templates/faults, monthly_report_edits, settings, roles, logs.

**Do not duplicate** these structures — extend or add only gaps (e.g. consumable_categories).

---

## 4. Integrity checklist (Phase 2 work)

| Area | Status | Notes |
|------|--------|-------|
| Primary keys | Assumed OK | Spot-check new tables |
| Foreign keys | Assumed incomplete on legacy | Query `information_schema` on restore DB |
| Unique constraints | Partial | Email uniqueness enforced in service; username intentionally non-unique |
| Indexes | Untested | Profile slow lists (tasks, reports, messages) |
| Transactions | Partial | PPE/asset stock must use DB transactions (Phase 6) |
| Soft delete / restore / purge | Present on several modules | Standardize patterns |
| created_at / updated_at / by | Partial | Enforce on new tables |
| Audit history | Logs module exists | Expand for security-sensitive actions |

---

## 5. Migration principles

1. Backup first (`SERVICE360_DEPLOYMENT_CHECKLIST.md`).
2. Versioned SQL or TypeORM migrations — prefer explicit SQL for prod control.
3. Expand-contract: add nullable columns → backfill → constrain.
4. Dual-write localStorage→API during short transition if needed; then remove localStorage writes.
5. Rollback scripts for each migration.

---

## 6. Issue stubs

| ID | Priority | Status | Description |
|----|----------|--------|-------------|
| DB-L1 | High | Not Started | Consumable categories → PostgreSQL |
| DB-L2 | Medium | Not Started | Staff rating options → PostgreSQL |
| DB-L3 | Medium | Not Started | Confirm asset categories fully API-backed |
| DB-L4 | Medium | Not Started | Confirm PPE categories fully API-backed |
| DB-FK1 | Medium | Not Started | Live FK/index audit on scratch restore |
| DB-PERSIST1 | High | Not Started | Cross-device persistence tests for categories/settings |

---

## 7. Dependencies

- Phase 1 security preferred before exposing new category APIs publicly.
- Phase 3 will add `organisation_id` to new and key existing tables — design Phase 2 tables with nullable `organisation_id` from day one where practical.
