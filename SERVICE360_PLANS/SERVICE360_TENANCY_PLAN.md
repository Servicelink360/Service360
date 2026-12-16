# Service360 — Multi-Subscriber Tenancy Plan (Phase 3)

**Status:** Design — **Not Started** (blocked until Phase 1 verified)  
**Critical distinction:** **Subscriber organisation** ≠ **customer company** (`customer_companies`).

---

## 1. Actor model

| # | Actor | Description |
|---|-------|-------------|
| 1 | Service360 platform operator | Platform Super Admin; cross-tenant support with audit |
| 2 | Subscriber organisation | Paying tenant (e.g. Servicelink) |
| 3 | Subscriber administrators | Org owner / org admins |
| 4 | Subscriber staff | Employees of the subscriber |
| 5 | Customer companies | Subscriber’s clients (`customer_companies`) |
| 6 | Customer administrators | Customer portal admins |
| 7 | Customer personnel | Contacts / directory personnel |
| 8 | Authorised customer staff | Customer-employed field users (Phase 5) |

Existing `userType` 1/2/3 remains for compatibility; map into richer roles in Phase 4.

---

## 2. Organisation model (proposed)

```
organisations
  id, name, slug, status, branding_*, billing_*, created_at, ...

organisation_memberships
  organisation_id, user_id, org_role, status, ...

-- Prefer adding organisation_id to business tables
-- Reuse customer_company_id / site_id / created_by where they already exist
```

Asset categories already reserve `organisation_id` (nullable) — wire it rather than inventing a parallel field name.

---

## 3. Isolation requirements

Every API query/mutation scoped by authenticated user’s organisation (and customer/site grants).

Apply to: users, staff, customers, companies, sites, services, tasks, messages, tickets, meetings, invoices, consumables, reports, training, credentials, assets, PPE, files, notifications, search, dashboards, exports.

**Frontend filtering is never sufficient.**

---

## 4. Staged migration (Servicelink → Org #1)

| Step | Action | Rollback |
|------|--------|----------|
| 1 | Create `organisations` + membership tables | Drop new tables |
| 2 | Insert Org #1 “Servicelink” (name TBD) | Delete org row |
| 3 | Add nullable `organisation_id` columns | Drop columns |
| 4 | Backfill all existing rows → Org #1 | Set null |
| 5 | Validate counts / orphan checks | Report only |
| 6 | Attach all existing users as members | Remove memberships |
| 7 | Enforce NOT NULL + FKs where safe | Relax constraints |
| 8 | Module verification suite | — |
| 9 | Enable hard isolation in services | Feature flag off |

**Preserve IDs and relationships** wherever possible.

---

## 5. Issues

| ID | Priority | Status | Description |
|----|----------|--------|-------------|
| TEN-1 | Critical | Not Started | organisations + memberships schema |
| TEN-2 | Critical | Not Started | Backfill Servicelink → org #1 |
| TEN-3 | Critical | Not Started | Service-layer org scope on all modules |
| TEN-4 | High | Not Started | Cross-org IDOR test suite |
| TEN-5 | High | Not Started | Feature flag for isolation enforcement |

---

## 6. Dependencies

- Phase 1 complete (auth trustworthy before tenancy).
- Phase 2 category tables include `organisation_id`.
- Backup + restore verified before constraint cutover.
