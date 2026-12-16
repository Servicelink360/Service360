# Service360 — Test Results and Phase Exit Suites

**Rule:** No issue status **Verified** and no phase closed without evidence here.  
**Rule:** After **every** phase implementation, run (1) that phase’s suite and (2) the **Regression pack**.  
**Environment default:** localhost admin `:3001`, API `:5301`; scratch DB for restores. Production only after approval.

---

## 1. Legend

| Result | Meaning |
|--------|---------|
| PASS | Expected behaviour observed |
| FAIL | Defect confirmed — must fix before phase exit |
| BLOCKED | Could not run (note blocker) |
| SKIP | Explicitly out of scope for this run |
| Not Started | Not run yet |

---

## 2. How to exit a phase

| Step | Action |
|------|--------|
| 1 | Complete implementation for the phase |
| 2 | Run **phase-specific** tests below |
| 3 | Run **Regression pack** (Section 4) |
| 4 | Record PASS/FAIL with date and short evidence |
| 5 | Fix FAILs; re-run failed cases |
| 6 | Add sign-off row in Section 10 |
| 7 | Only then start the next phase |

Actors to use when testing (as available): **Admin**, **Staff**, **Customer Admin**.

---

## 3. Backup / restore

| Test ID | Date | Result | Evidence | Notes |
|---------|------|--------|----------|-------|
| TEST-BACKUP-001 | — | Not Started | `deploy/database/backup_rds_2026-12-15_1330.sql` | Restore to scratch Postgres; smoke counts — before schema migrations |

---

## 4. Regression pack (run after every phase)

Smoke that core product still works. Mark each row each time a phase exits.

| Test ID | What to verify | Roles | P1 | P2 | P3 | P4 | P5 | P6 | P7 | P8 | P9 | P10 | P11 |
|---------|----------------|-------|----|----|----|----|----|----|----|----|----|-----|-----|
| REG-AUTH-01 | Sign in / sign out | All | | | | | | | | | | | |
| REG-NAV-01 | Sidebar loads correct groups | All | | | | | | | | | | | |
| REG-MSG-01 | Open messages; send or view thread | Admin/Staff/Cust | | | | | | | | | | | |
| REG-TIC-01 | Open tickets list | Admin/Cust | | | | | | | | | | | |
| REG-OPS-01 | Tasks / my-tasks list loads | Admin/Staff | | | | | | | | | | | |
| REG-CAM-01 | Field camera still captures frame + stamp (Sydney time, address, lat/lng) | Staff | | | | | | | | | | | |
| REG-DIR-01 | Sites / customers / staff list loads | Admin | | | | | | | | | | | |
| REG-RPT-01 | New Reports list opens | Admin/Staff/Cust | | | | | | | | | | | |
| REG-INV-01 | Invoices list opens | Admin/Cust | | | | | | | | | | | |
| REG-CON-01 | Consumables list opens | Admin/Cust | | | | | | | | | | | |
| REG-AST-01 | Asset register opens | Admin/Cust | | | | | | | | | | | |
| REG-PPE-01 | PPE register opens | Admin | | | | | | | | | | | |
| REG-CRD-01 | Staff credentials / My credentials opens | Admin/Staff | | | | | | | | | | | |
| REG-TRN-01 | Training or toolbox page opens | Admin/Staff | | | | | | | | | | | |
| REG-UPL-01 | Authenticated upload still works; unauth upload denied | Admin | | | | | | | | | | | |
| REG-PDF-01 | One PDF generate/open still works (report or invoice) | Admin | | | | | | | | | | | |
| REG-PERSIST-01 | Change survives refresh + logout/login | Admin | | | | | | | | | | | |

Fill cells with PASS/FAIL and date in notes when run (or keep a dated subsection under Section 10).

---

## 5. Phase 1 — Security suite

| Test ID | Linked issue | Result | Date | Evidence |
|---------|--------------|--------|------|----------|
| TEST-SEC-C1 | SEC-C1 | In Progress | 2026-12-16 | Endpoint removed; smoke via `deploy/scripts/smoke-phase1-security.js` |
| TEST-SEC-C2a | SEC-C2 | In Progress | 2026-12-16 | JWT on upload controller; unauth → 401 |
| TEST-SEC-C2b | SEC-C2 | In Progress | 2026-12-16 | Same |
| TEST-SEC-C2c | SEC-C2 | In Progress | 2026-12-16 | Same |
| TEST-SEC-C2d | SEC-C2 | In Progress | 2026-12-16 | v2 uploadFile under same controller guard |
| TEST-SEC-C3a | SEC-C3 | In Progress | 2026-12-16 | JwtAuthGuard on uploadImage |
| TEST-SEC-C3b | SEC-C3 | In Progress | 2026-12-16 | JwtAuthGuard on generatePresignedUrl |
| TEST-SEC-H1 | SEC-H1 | In Progress | 2026-12-16 | Admin Roles + assertAdmin on user admin APIs |
| TEST-SEC-H2 | SEC-H2 | In Progress | 2026-12-16 | forceType for createUser; body type allow-list only |
| TEST-SEC-H3 | SEC-H3 | Not Started | | Staged — static `/public/upload` still public (needs dual-read / backup) |
| TEST-SEC-H5 | SEC-H5 | In Progress | 2026-12-16 | Global APP_GUARD JwtAuthGuard + `@Public()` |
| TEST-SEC-M2 | SEC-M2 | In Progress | 2026-12-16 | Strict imageFileFilter allow-list |
| TEST-SEC-M4 | SEC-M4 | In Progress | 2026-12-16 | Create-user email no longer includes plaintext password |
| TEST-SEC-REG | Regression | Not Started | | Section 4 pack after Phase 1 |

**Pre-fix baseline (15 Dec 2026):** tryPassword → **200 + hash**; generatePresignedUrl without auth → **500** (not 401).

---

## 6. Phase 2 — Database suite

| Test ID | Result | Date | Evidence |
|---------|--------|------|----------|
| TEST-DB-L1 | Not Started | | Consumable categories survive logout/login and second browser |
| TEST-DB-L2 | Not Started | | Staff rating options not only in localStorage |
| TEST-DB-CAT | Not Started | | Asset/PPE/credential categories API-backed |
| TEST-DB-MIG | Not Started | | Migration apply + rollback on scratch DB |
| TEST-DB-REG | Not Started | | Section 4 regression pack |

---

## 7. Phase 3 — Tenancy / isolation suite

| Test ID | Result | Date | Evidence |
|---------|--------|------|----------|
| TEST-TEN-BACKFILL | Not Started | | Servicelink rows owned by org #1; counts match |
| TEST-TEN-CROSS-ORG | Not Started | | Org A user cannot read Org B |
| TEST-TEN-CROSS-CUSTOMER | Not Started | | Customer A cannot read Customer B |
| TEST-TEN-SEARCH | Not Started | | Search/dashboard/export respect org |
| TEST-TEN-REG | Not Started | | Section 4 regression pack |

---

## 8. Phases 4–11 — suite stubs

Expand rows when each phase starts. Minimum for each phase exit:

| Phase | Must cover | Regression |
|-------|------------|------------|
| 4 Permissions | Matrix actions Allow/Deny for Admin/Staff/Customer; no self-approve credentials | Yes |
| 5 Customer portal | Configurable access; customer staff ≠ subscriber staff; own assets only | Yes |
| 6 Modules | Messages, tickets, tasks, camera stamps, directory, credentials, assets, PPE stock txns | Yes |
| 7 Finance | Invoice GST/totals; consumables; any new finance modules | Yes |
| 8 UI | Desktop + mobile (≥320px) key screens; no lost columns | Yes |
| 9 PDF/Reports | A4 chrome; photos/signatures real; privacy on exports; monthly dates | Yes |
| 10 Notifications | Org-scoped; no duplicate spam; settings in PostgreSQL | Yes |
| 11 Commercial | Onboarding; webhooks; entitlements enforced server-side; no card storage | Yes |

---

## 9. Performance (measure, do not invent)

| Test ID | Metric | Result | Notes |
|---------|--------|--------|-------|
| TEST-PERF-API | p50/p95 key list endpoints | Not Started | Record real timings |
| TEST-PERF-PDF | PDF generation time sample | Not Started | |
| TEST-PERF-UI | Heavy page interactive | Not Started | |

---

## 10. Phase sign-off log

| Date | Phase | Phase suite | Regression | Approver | Notes |
|------|-------|-------------|------------|----------|-------|
| | | | | | |

---

## 11. Failure policy

- Any **FAIL** in phase-specific or regression pack → phase stays open.  
- Document root cause and fix; re-run failed tests + impacted neighbours.  
- Do not mark commercial checklist items complete without matching PASS rows here.
