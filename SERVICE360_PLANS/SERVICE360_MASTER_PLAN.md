# Service360 — Master Development and Commercial Launch Plan

**Created:** 15 December 2026  
**Primary evidence:** `SERVICE360_AUDIT.md`  
**Architecture constraint:** Improve in place — preserve React admin, NestJS API, PostgreSQL, TypeORM, Redis, existing modules, and EC2 fast-deploy (`deploy/PUSH-CHANGED.cmd`). Do not rebuild from scratch.  
**Execution rule:** Complete and verify each approved phase before dependent phases. No production deploy without explicit approval.  
**Testing rule:** After **every** phase implementation, run the full phase exit suite in `SERVICE360_TEST_RESULTS.md` (phase-specific tests + regression pack). Do not start the next phase until that suite is recorded PASS (or failures are fixed and re-run).

---

## 1. Objective

Transform Service360 into a **secure, reliable, professional, multi-subscriber facilities-management SaaS** while keeping the current product operational for the Servicelink operator.

Success means:

1. Critical/High security defects closed and regression-tested.
2. Permanent business data in PostgreSQL (not localStorage).
3. True **subscriber organisation** isolation (distinct from customer companies).
4. Configurable roles/permissions across platform, subscriber, staff, and customer.
5. Professional desktop/mobile UI consistency.
6. Commercial onboarding + billing only after isolation is verified.

---

## 2. Document set (living)

| # | Document | Purpose |
|---|----------|---------|
| 1 | `SERVICE360_MASTER_PLAN.md` | This file — phases, order, gates |
| 2 | `SERVICE360_SECURITY_REMEDIATION.md` | Phase 1 issues, proposed changes, status |
| 3 | `SERVICE360_DATABASE_AUDIT.md` | Persistence gaps, migrations, integrity |
| 4 | `SERVICE360_TENANCY_PLAN.md` | Organisation model, isolation, data migration |
| 5 | `SERVICE360_PERMISSIONS_MATRIX.md` | Roles, permissions, default access |
| 6 | `SERVICE360_MODULE_AUDIT.md` | Per-module improvement backlog |
| 7 | `SERVICE360_UI_STANDARDS.md` | Design system, tables, mobile |
| 8 | `SERVICE360_TEST_RESULTS.md` | Security/functional/data/perf evidence |
| 9 | `SERVICE360_COMMERCIAL_READINESS.md` | Launch checklist (0/13) |
| 10 | `SERVICE360_DEPLOYMENT_CHECKLIST.md` | Backup, migrate, deploy, rollback |

Issue tracking convention (all issue docs):

- Unique ID, module, priority, description, evidence, files, endpoints, solution, dependencies, status, tests, remaining risks.
- Statuses: **Not Started** | **In Progress** | **Implemented** | **Verified** | **Blocked**.
- Do not mark **Verified** without test evidence in `SERVICE360_TEST_RESULTS.md`.

---

## 3. Phase overview and gates

| Phase | Name | Gate to exit |
|-------|------|--------------|
| **1** | Security remediation | C1–C3 + H1–H5 closed; Phase 1 security suite + regression pack PASS |
| **2** | Database & permanent storage | No permanent business config in localStorage; Phase 2 + regression PASS |
| **3** | Multi-subscriber architecture | Org model live; backfill OK; isolation + regression PASS |
| **4** | Users, roles, permissions | Backend permissions enforced; role matrix + regression PASS |
| **5** | Customer portal extensions | Customer/staff/asset access tests + regression PASS |
| **6** | Existing module improvements | Module workflow suite + camera/regression PASS |
| **7** | Finance & procurement | Invoice/GST/consumables tests + regression PASS |
| **8** | Desktop & mobile UI | Desktop + mobile UI suite + regression PASS |
| **9** | Reports & PDF | PDF/report suite + privacy + regression PASS |
| **10** | Notifications & automation | Notification dedupe/scope tests + regression PASS |
| **11** | Commercial SaaS launch | Onboarding/billing/entitlement tests + regression PASS |
| **12** | Testing, performance, deployment | Full suite green; deploy only with approval |

### Mandatory testing after every phase

1. **Phase-specific tests** — cover what that phase changed (see `SERVICE360_TEST_RESULTS.md`).  
2. **Regression pack** — smoke every major module so earlier work still works (admin, staff, customer where applicable).  
3. **Roles** — at least Admin, Staff, and Customer paths for affected features.  
4. **Persistence** — refresh, logout/login, and (when relevant) another browser/device.  
5. **Record evidence** — date, result, notes in `SERVICE360_TEST_RESULTS.md`.  
6. **Sign-off** — phase marked complete only after suite PASS (or known FAILs fixed and re-verified).

**Do not** implement all phases in parallel. **Do not** add unrelated features during Phase 1. **Do not** skip testing to “move faster.”

---

## 4. Phase 1 — Security remediation (START HERE)

See `SERVICE360_SECURITY_REMEDIATION.md` for full issue register and proposed design.

### 4.1 Protect existing work (current state — 15 Dec 2026)

| Item | Status |
|------|--------|
| Git branch | `main` @ `4570fe5` (synced with `origin/main`) |
| Uncommitted work | **Yes** — multiple modified admin/API files + `.env` / `.env.prod` |
| Latest RDS backup | `deploy/database/backup_rds_2026-12-15_1330.sql` (11.58 MB, read-only via EC2) |
| Backup restore verified | **Not yet** — required before Phase 1 migrations |
| Production deploy | **Forbidden** until explicit approval |

**Proposed branch strategy (awaiting approval):**

1. Stash or commit unrelated WIP on a branch `wip/pre-security-preserve` (never commit `.env` secrets).
2. Create `security/phase-1-remediation` from clean `main`.
3. Implement Phase 1 only on that branch; localhost-only verification.
4. Keep `SERVICE360_AUDIT.md` and plan docs on `main` or the security branch as approved.

### 4.2 Scope summary

1. Remove/lock `GET /v1/users/tryPassword`.
2. JWT on all upload / Excel / common upload & presign routes.
3. Global default-deny JWT (`APP_GUARD`) + `@Public()` allow-list.
4. Harden user administration (no client-trusted type/flags).
5. Private document access (signed URLs or auth download); keep public branding assets.
6. Upload validation (ext, MIME, magic bytes), size limits, safe keys.
7. Invite links instead of plaintext password emails; Swagger/debug lockdown; rate limits; Redis session review.

### 4.3 Proposed changes — pending approval

No Phase 1 code has been applied yet. Implementation starts only after you approve the approach in `SERVICE360_SECURITY_REMEDIATION.md` §Proposed design.

---

## 5. Phases 2–12 (summary)

| Phase | One-line intent |
|-------|-----------------|
| 2 | PostgreSQL for categories/settings; FKs/indexes/soft-delete integrity |
| 3 | `organisations` + ownership columns; migrate Servicelink → org #1 |
| 4 | Platform + org roles; granular permissions; compliance roles separate |
| 5 | Configurable customer portal; customer staff ≠ subscriber staff; shared Asset Register |
| 6 | Harden Messages/Tickets/Meetings, Ops (preserve camera), Directory, Credentials, Assets, PPE |
| 7 | Invoice QA; consumables categories in DB; quotations/POs/bills/expenses when approved |
| 8 | Design tokens (#146438 family); compact tables; mobile sheets |
| 9 | PDF standard; monthly/asset/PPE/compliance reports with privacy |
| 10 | Central notification service + history in PostgreSQL |
| 11 | Org onboarding, Stripe (or equiv.), platform admin console |
| 12 | Security/functional/data/perf tests; EC2 fast-deploy only |

Detail lives in the specialised documents listed above.

---

## 6. Default permission matrix (commercial target)

Configurable per organisation. Defaults:

| Functionality | Platform Admin | Subscriber Admin | Staff | Customer Admin |
|---------------|----------------|------------------|-------|----------------|
| Manage subscribers | Yes | No | No | No |
| Organisation settings | Restricted support | Own | No | No |
| Manage staff | Restricted support | Own | No | Own customer staff |
| Manage customers | Restricted support | Own | No | No |
| Job sites | Restricted support | Own | Assigned | Own |
| Tasks | Restricted support | Own | Assigned | Authorised |
| Assets | Restricted support | Own portfolio | Assigned | Own |
| PPE | Restricted support | Own portfolio | Assigned | Authorised own |
| Staff Credentials | Restricted support | Authorised | Own | Authorised own staff |
| Reports | Restricted support | Own | Authorised | Own |
| Invoices | Restricted support | Own | Restricted | Own |
| Subscription | Manage platform | Own | No | No |

Full matrix: `SERVICE360_PERMISSIONS_MATRIX.md`.

---

## 7. Commercial launch checklist

Tracked in `SERVICE360_COMMERCIAL_READINESS.md` (currently **0/13**).

1. Critical security vulnerabilities resolved  
2. Sensitive documents protected  
3. Permanent business data stored in PostgreSQL  
4. Subscriber organisation isolation verified  
5. Customer and staff permissions verified  
6. Existing Servicelink records migrated safely  
7. Asset and PPE transactions tested  
8. Desktop and mobile workflows tested  
9. PDF and financial calculations verified  
10. Backup restoration tested  
11. Subscriber onboarding implemented  
12. Subscription and billing tested  
13. Production deployment approved  

---

## 8. Immediate next actions (require your approval)

1. **Approve Phase 1 design** in `SERVICE360_SECURITY_REMEDIATION.md`.
2. **Preserve WIP:** branch/stash uncommitted work (exclude secrets).
3. **Verify backup restore** of `backup_rds_2026-12-15_1330.sql` on a scratch DB (not production).
4. **Implement Phase 1 on localhost** on `security/phase-1-remediation`.
5. Record tests in `SERVICE360_TEST_RESULTS.md`; mark issues Verified only with evidence.
6. **No EC2 deploy** until you explicitly approve.

---

## 9. Out of scope for Phase 1

- Multi-org tenancy schema (Phase 3).
- Stripe / onboarding (Phase 11).
- New finance modules (Phase 7.2).
- Broad UI redesign (Phase 8).
- Unrelated WIP in schedule-tasks / new-reports / users.service local edits (park on preserve branch).
