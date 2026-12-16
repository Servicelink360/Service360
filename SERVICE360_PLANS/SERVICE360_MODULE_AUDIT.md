# Service360 — Module Improvement Audit (Phases 5–7, 6 detail)

**Status:** Backlog — execute after Phases 1–4 gates  
**Nav source:** `options.ts` admin/staff/customer groups  
**Preserve:** Existing modules; improve in place. Field camera stamp rules unchanged.

---

## 1. Communication (Phase 6.1)

| ID | Priority | Status | Focus |
|----|----------|--------|-------|
| MOD-COM-1 | Medium | Not Started | Unread counts accuracy |
| MOD-COM-2 | Medium | Not Started | Notifications + attachments ACL |
| MOD-COM-3 | Medium | Not Started | Ticket assignment + status history |
| MOD-COM-4 | Low | Not Started | Meeting invites/history permissions |

Improve existing Messages / Tickets / Team Meeting before new channels.

---

## 2. Operations (Phase 6.2)

| ID | Priority | Status | Focus |
|----|----------|--------|-------|
| MOD-OPS-1 | High | Not Started | Assignments, schedules, overdue/missed |
| MOD-OPS-2 | High | Not Started | GPS radius / attendance calculations |
| MOD-OPS-3 | Critical | Not Started | Camera: keep PhoneCamera capture + Sydney time / address / lat,lng stamp order |
| MOD-OPS-4 | Medium | Not Started | Supervisor approvals + photo evidence |

**Do not** replace working shutter with unrelated file-picker capture.

---

## 3. Directory (Phase 6.3)

| ID | Priority | Status | Focus |
|----|----------|--------|-------|
| MOD-DIR-1 | High | Not Started | Org ownership + relationships |
| MOD-DIR-2 | Medium | Not Started | Duplicate prevention, search, A–Z sites |
| MOD-DIR-3 | Medium | Not Started | Central **service icon registry** reused everywhere |

---

## 4. Staff Management (Phase 6.4)

| ID | Priority | Status | Focus |
|----|----------|--------|-------|
| MOD-STAFF-1 | High | Not Started | Attendance / training / toolbox / induction API + org scope |
| MOD-STAFF-2 | High | Not Started | Credentials: WWCC, NDIS, licences, White Card, insurance, etc. |
| MOD-STAFF-3 | High | Not Started | Verify/reject, expiry reminders, history, compliance reports |
| MOD-STAFF-4 | High | Not Started | No self-approval; privacy for sensitive docs (ties Phase 1 files) |

---

## 5. Asset Register (Phase 6.5)

Preserve single Asset Register (no duplicate DB).

| ID | Priority | Status | Focus |
|----|----------|--------|-------|
| MOD-AST-1 | High | Not Started | Field completeness (ID, QR, ownership, lifecycle costs, …) |
| MOD-AST-2 | High | Not Started | Ownership types: subscriber / customer / leased / hired / third-party |
| MOD-AST-3 | Medium | Not Started | Integrate tasks/faults/procurement — no duplicate workflows |
| MOD-AST-4 | Medium | Not Started | Scheduled + reactive maintenance |

---

## 6. PPE Management (Phase 6.6)

Keep separate under Assets & PPE.

| ID | Priority | Status | Focus |
|----|----------|--------|-------|
| MOD-PPE-1 | High | Not Started | Stock movements with DB transactions; no negative stock |
| MOD-PPE-2 | Medium | Not Started | Sizes, expiry, inspections, acknowledgements |
| MOD-PPE-3 | Medium | Not Started | Link reusable PPE (e.g. harness) to asset when appropriate — no duplicate inspection stores |

---

## 7. Customer portal (Phase 5)

Same app, same DB; configurable grants.

| ID | Priority | Status | Focus |
|----|----------|--------|-------|
| MOD-CUS-1 | High | Not Started | Configurable access to sites, services, tickets, messages, tasks, reports, invoices, consumables, assets |
| MOD-CUS-2 | High | Not Started | Customer staff ≠ subscriber staff; never see unrelated orgs/customers |
| MOD-CUS-3 | Medium | Not Started | Customer-owned assets via existing register |

---

## 8. Finance (Phase 7)

| ID | Priority | Status | Focus |
|----|----------|--------|-------|
| MOD-FIN-1 | High | Not Started | Invoice numbering, GST, balances, tax PDF — verify calculations |
| MOD-FIN-2 | High | Not Started | Consumable categories → PostgreSQL (DB-L1) |
| MOD-FIN-3 | Medium | Not Started | Design quotations / POs / supplier bills / expenses **after** security+DB — implement only if approved |

Place new finance items under **Finance & Procurement** nav (workspace rule).

---

## 9. Reports / PDF / Notifications

See Phase 9–10 in `SERVICE360_MASTER_PLAN.md` and `SERVICE360_UI_STANDARDS.md` (PDF chrome). Issue IDs to be expanded when those phases open:

- `MOD-RPT-*` monthly/asset/PPE/compliance reports  
- `MOD-NTF-*` central notifications  

---

## 10. Execution note

Park unrelated local WIP (schedule-tasks, new-reports, etc.) on preserve branch; fold into module issues only after Phase 1.
