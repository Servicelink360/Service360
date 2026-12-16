# Service360 — Complete Application Audit

**Audit date:** 15 December 2026  
**Scope:** Local React admin (`http://localhost:3001`), NestJS API (`http://localhost:5301`), PostgreSQL schema as reflected in TypeORM entities and migrations/patches  
**Method:** Static code review of `service_link_admin-main` and `service_link_api-main`, limited live probing of unauthenticated localhost endpoints, browser snapshot of the sign-in page  
**Constraints respected:** No code changes, no database writes, no deploy  

**Evidence legend**

| Tag | Meaning |
|-----|---------|
| **Verified** | Confirmed in source and/or by live localhost probe |
| **Assumed** | Inferred from architecture; not runtime-tested with authenticated sessions |
| **Untested** | Requires logged-in UI walkthrough or production-like data |

---

## Executive summary

Service360 is a mature single-operator facility-management platform with strong module coverage (operations, reports, finance, staff compliance, assets/PPE, training). It is **not commercially ready as a multi-subscriber SaaS product**. User/customer isolation exists for several customer-facing flows, but **core admin APIs and file upload surfaces have serious authorization gaps**. Permanent business configuration still lives in **browser localStorage** in places. Multi-tenant `organisation_id` columns are reserved but unused. There is **no subscription/billing product**.

**Commercial launch readiness:** **Not ready** for public multi-tenant launch. Suitable for continued single-tenant / controlled operator use only after Critical and High security items are closed.

**Localhost status (Verified):** Admin UI listening on port **3001** (sign-in reachable). API listening on port **5301**. Full authenticated module walkthrough was **not** performed (no credentials used in this audit).

---

## 1. User access

### 1.1 Model (Verified)

| Type | Code | Nav source |
|------|------|------------|
| Customer | `userType = 1` | `optionsCustomer` + `customerNavGroups` |
| Staff | `userType = 2` | `optionsStaff` + `staffNavGroups` |
| Admin (operator) | `userType = 3` | `options` + `adminNavGroups` |

- Frontend route gate: JWT presence in Redux/`localStorage` (`router.js` `PrivateRoute`) — **not** fine-grained route ACLs.
- Sidebar menus differ by type (`Sidebar.tsx` + `options.ts`). Extra **Users → Admins** appears only when admin has roleId `USER`.

### 1.2 Subscriber administration (Verified / Assumed)

- **Verified:** Admin user CRUD exists under Users/Admins (`users.controller.ts`, admin containers).
- **Verified:** Role assignments via `user_roles` / `roles` entities; role checks on frontend are largely menu-based.
- **Assumed:** “Subscriber” ≈ the single operator admin tenant today — there is no separate subscriber/org signup product with plan tiers.

### 1.3 Customer accounts (Verified)

- Customers link to `customers` + `customer_companies`.
- Customer nav: messages, tickets, invoices, consumables, asset register, limited reports, customer personnel, help.
- Several services scope by `company_id` (e.g. invoices, monthly reports, messages personnel email allow-list).

### 1.4 Staff accounts (Verified)

- Staff nav limited to field tools, reports, training/toolbox/induction, my credentials.
- Staff credentials API enforces admin vs own-staff document access in service layer (`staff-credentials.service.ts` `assertAdmin` / own `staffUserId`).

### 1.5 Roles and permissions (Verified — High risk)

- `RolesGuard` only compares JWT `user.type` to `@Roles(...)` numbers — it is **not** a fine-grained permission engine.
- Many controllers use `JwtAuthGuard` only; role enforcement is inconsistent and often commented out.
- **Verified:** In `users.controller.ts`, admin-only checks are **commented out** on `GET /users`, `POST /users`, `PATCH /users/:id`, `PUT changeStatus`, `PUT resetPassword`.
- **Verified:** `UsersService.create` does **not** require caller to be admin; `data.type` comes from `resolveUserType(body)` (client-controlled), so the `userType.STAFF` argument on `createUser` can be overridden by body `type`.

### 1.6 Organisation / customer isolation (Verified / Assumed)

- **Verified:** Customer-scoped features often filter by `company_id` (monthly reports, invoices, consumable deliveries, messages).
- **Verified:** Assets categories entity documents `organisation_id` as “reserved for multi-tenant isolation (nullable until org model is wired)” — **not wired**.
- **Assumed:** Staff of one customer company may still see broader data depending on endpoint; not exhaustively tested per module.
- **Untested:** Cross-customer IDOR attempts with authenticated customer tokens.

---

## 2. Application modules — findings

Nav structure from `service_link_admin-main/src/containers/Sidebar/options.ts` (Verified).

### 2.1 Communication

| Item | Status | Notes |
|------|--------|-------|
| Messages | Present | Admin/staff/customer threads; company personnel email restrictions for customers (**Verified** in `messages.service.ts`) |
| Tickets | Present | Admin + customer |
| Team meetings | Admin only | Staff/customer groups omit meetings |

**Issues**

- **Medium (Assumed):** Large client containers; unread/deep-link edge cases need live QA.
- **Low (Verified):** UI relies on `localStorage` profile for display context (session cache — acceptable if refreshed on login).

### 2.2 Operations

| Item | Status | Notes |
|------|--------|-------|
| Field photos / camera | Present | Stamp rules documented in workspace rules |
| Tasks (admin today / staff my-tasks) | Present | |
| Site check-in | Staff | |

**Issues**

- **Medium (Assumed):** Schedule-tasks / job-site shift UIs have substantial uncommitted local diffs in the working tree — treat as unstable until reviewed (not part of last deploy set).
- **Low (Verified):** Label inconsistency previously noted (“Staffs” → “Staff” on Update Shift) — fixed in recent commit.

### 2.3 Finance & Procurement

| Item | Status | Notes |
|------|--------|-------|
| Invoices | Present | Customer-scoped in service |
| Consumables | Present | Deliveries, suppliers, email settings |

**Issues**

- **High (Verified):** Consumable **categories** persisted in **localStorage** (`CONSUMABLE_CATEGORIES_KEY` in `consumables/index.tsx`) — not shared across browsers/devices; lost on logout if storage cleared; not PostgreSQL.
- **Medium (Verified):** Quotations, purchase orders, supplier bills, expense management called out as future modules in workspace rules — **not implemented**.
- **Assumed:** Invoice PDF/tax calculations need numeric regression tests (Untested).

### 2.4 Directory

| Item | Status | Notes |
|------|--------|-------|
| Services, companies, staff, customers, sites | Admin | Under Directory group |
| Admin personnel | Admin | |
| Customer personnel | Customer | |

**Issues**

- **High (Verified):** User list/create/update authorization gaps (see §1.5, §5).
- **Medium (Assumed):** Soft-delete / restore flows exist; purge and audit-trail completeness untested.

### 2.5 Reports & Compliance

| Item | Status | Notes |
|------|--------|-------|
| New reports, safety audits, faults, monthly, incident | Present | Templates + PDF generation |
| Report templates | Admin | |

**Issues**

- **Medium (Assumed):** Monthly report editing is powerful; client-visible gating exists — verify customers cannot fetch non-visible months (partially coded in `monthly-reports.service.ts`).
- **Low (Verified):** Recent inspection-date UI/PDF layout improvements deployed; full PDF clickability depends on draft `dateLinks` being present (**Assumed** for older drafts).

### 2.6 Staff Management

| Item | Status | Notes |
|------|--------|-------|
| Staff attendance | Admin | |
| Training / toolbox / induction | Present | Role-split admin vs staff |
| Staff credentials / My credentials | Present | API-backed |

**Issues**

- **Medium (Verified):** Frontend still contains demo seed file `staff-credentials/data.ts` (John Doe sample docs). **Not imported** by `index.tsx` today — dead/demo artifact risk if reconnected.
- **High (Verified):** Credential file URLs under `/public/upload/` are statically served without auth (`main.ts` `useStaticAssets`) — knowing the path may expose documents (**Assumed** exploitability if URLs leak or are guessable).
- **Low (Verified):** Staff rating **option list** customizations stored in localStorage (`StaffRatingSelect.tsx`); rating **values** appear API-backed.

### 2.7 Assets & PPE

| Item | Status | Notes |
|------|--------|-------|
| Asset register + lifecycle entities | Present | DB entities for inspection/maintenance/allocation |
| PPE management | Present | Parallel structure |

**Issues**

- **Medium (Verified):** Default category constants in frontend; localStorage keys for categories were removed/migrated in places — confirm all category CRUD is API-only (partially Verified).
- **Medium (Verified):** `organisation_id` unused — no true multi-org asset isolation.

### 2.8 Administration

| Item | Status | Notes |
|------|--------|-------|
| Users / roles / settings | Present | |
| How-to help | Present | |

**Issues**

- **Critical/High:** See §5 (open debug endpoint, weak admin API guards).
- **Medium (Verified):** Sign-up UI exists (`SignUp.tsx`) calling `auth/signUp` — not a polished subscriber onboarding + billing funnel.

---

## 3. Database and storage

### 3.1 localStorage used for permanent / shared business data (Verified)

| Key / area | File | Risk |
|------------|------|------|
| Consumable categories | `consumables/index.tsx` | Categories not in PostgreSQL; device-local |
| Staff rating option labels | `StaffRatingSelect.tsx` | Custom labels device-local |
| Auth tokens + profile + settings | `redux/auth`, `utility.js` | Expected for session; cleared on logout (`localStorage.clear`) |
| Theme / PWA dismiss / AG Grid column state | Various | UX prefs — OK |

**Not verified as localStorage business stores:** Assets/PPE appear to prefer API categories (local keys removed on load in places).

### 3.2 Hardcoded / demonstration data (Verified)

| Item | Location | Notes |
|------|----------|-------|
| Staff credentials demo docs | `staff-credentials/data.ts` | John Doe samples; unused import currently |
| Default category lists | PPE/assets/consumables/credentials defaults | Seed defaults — OK if DB can override |
| Training module copy | `training.service.ts` | Long hardcoded educational content |
| Legacy logo URL | `helpers/util.ts` | Hardcoded host `http://3.104.215.45:8001/...` |

### 3.3 Relationships / schema (Verified / Assumed)

- **Verified:** Broad TypeORM entity set (~80 entities) covering users, sites, tasks, tickets, invoices, consumables, assets/PPE, training, toolbox, staff credentials, messages, faults, templates.
- **Verified:** Soft-delete patterns on several domains; monthly_report_edits has client_visible / deleted_at / purged_at.
- **Assumed:** Some historical MySQL→Postgres patches live in `postgres-schema-patch.service.ts` — complexity increases drift risk.
- **Assumed:** Not every FK is enforced at DB level for older tables (needs `information_schema` review on live RDS — **Untested** in this pass).

### 3.4 Documents and photographs (Verified)

- Uploads to `./public/upload/files` and/or S3 (`upload.controller.ts`, `s3-upload.helper.ts`).
- Static serve: `/public/upload/` (**no auth**).
- Field photos and report PDFs follow existing pipelines (`user-tasks`, PDF helpers).
- Body size for multipart parser configured up to **50MB** (`main.ts`).

### 3.5 Persistence after logout/login (Assumed / Partial Verified)

- **Verified:** Logout clears localStorage (`utility.js`).
- **Assumed:** API-backed entities persist correctly across sessions.
- **Verified gap:** Consumable categories / custom rating labels **do not** survive across devices and may disappear after clear — operators may think data was “lost”.

---

## 4. UI and UX

### 4.1 Desktop / mobile (Assumed + limited Verified)

- **Verified:** Sign-in page loads on localhost:3001; marketing-style header + login form present.
- **Verified:** Mobile sidebar drawer implementation exists (`Sidebar.tsx`).
- **Assumed:** Field camera / credentials mobile CSS recently worked; full responsive matrix across all modules **Untested** in this audit.
- Workspace rules document known camera stamp requirements — treat as regression-sensitive.

### 4.2 Consistency (Assumed)

- Nav group colours are intentional (`adminNavGroups` palette).
- Mix of Ant Design v4 patterns, marketing CSS, and module-specific sheets → visual inconsistency likely across older vs newer modules (**Assumed**).
- Icon mapping centralized in `LEAF_ICONS` — generally good.

### 4.3 Tables, forms, modals (Assumed)

- Heavy Ant Design Modal/Form usage; known historical issues with `onOk` not awaiting async saves (credentials work addressed some).
- AG Grid column state in localStorage — personal preference, OK.

### 4.4 Spacing / scrolling / navigation (Assumed)

- Long containers (consumables, credentials, monthly report) risk excessive scroll — needs design QA.
- Navigation groups align with product draft; Finance & Procurement correctly limited to invoices + consumables.

### 4.5 Broken controls (Untested)

- Authenticated click-through of every control was **not** performed.
- Working tree contains unrelated dirty files (schedule-tasks, new-reports, users.service, etc.) that may indicate in-progress fixes not yet shipped.

---

## 5. Security

### 5.1 Critical (Verified)

| ID | Finding | Evidence | Recommendation |
|----|---------|----------|----------------|
| C1 | **Unauthenticated password-hash debug endpoint** | `GET /v1/users/tryPassword` returns HTTP 200 and bcrypt hash of `123456` on localhost without JWT | Remove endpoint or protect behind admin + non-production flag |
| C2 | **Unauthenticated file upload endpoints** | `UploadController` `POST uploadFile`, `uploadFiles`, `import-excel`, `uploadFile` v2 have **no** `@UseGuards(JwtAuthGuard)` (only `geo/reverse` is guarded) | Require JWT (+ role) on all upload routes; virus/size limits; randomize keys |
| C3 | **Unauthenticated common upload helpers** | `POST /v1/common/uploadImage`, `POST /v1/common/generatePresignedUrl` lack guards; presign probe returned **500** (ran without 401) | Add JWT; validate content-type/path |

### 5.2 High (Verified / Assumed)

| ID | Finding | Evidence | Recommendation |
|----|---------|----------|----------------|
| H1 | Admin user APIs missing role enforcement | Commented checks in `users.controller.ts`; `create` ignores caller type | Enforce `RolesGuard` + service-layer admin asserts; ignore client `type` elevation |
| H2 | Client-controlled user `type` on create/update | `resolveUserType(body)` | Force type from route/server policy |
| H3 | Public static credential/document files | `/public/upload/` static assets | AuthZ proxy, signed URLs, or private bucket |
| H4 | Staff document privacy depends on obscure URLs | Credential attachments stored as public paths | Same as H3; audit referrers/logs |
| H5 | No global `APP_GUARD` JWT | Guards applied per-route | Prefer global JWT + `@Public()` allow-list |

### 5.3 Medium

| ID | Finding | Evidence | Recommendation |
|----|---------|----------|----------------|
| M1 | Frontend auth is token-presence only | `PrivateRoute` | Add route→role map matching sidebar |
| M2 | `imageFileFilter` allows broad set (dll, evtx, dat, etc.) | `helpers/util.ts` | Tighten allow-list; block executables |
| M3 | Swagger enabled (obscure path in non-DEV) | `main.ts` | Disable or IP-restrict in production |
| M4 | Passwords emailed in plaintext on account create | `users.service.ts` create + SendMail | Invite/reset links instead |

### 5.4 Customer isolation & API auth (Verified / Untested)

- JWT auth present on most business controllers (**Verified** pattern).
- Customer isolation implemented in several services (**Verified** samples: invoices, monthly reports, messages).
- Exhaustive IDOR matrix **Untested**.

---

## 6. Functionality

### 6.1 Incomplete features (Verified)

- Finance: no quotations / POs / supplier bills / expenses (nav rules list as future).
- Multi-tenant organisation model reserved, not implemented.
- Subscription/payment absent.
- Subscriber self-serve onboarding incomplete vs commercial SaaS expectations.

### 6.2 Broken / risky workflows (Assumed / Verified)

- **Verified:** Open security holes can break trust in otherwise working workflows (upload/user admin).
- **Assumed:** Soft-delete + restore across users/credentials/reports need end-to-end QA.
- **Untested:** Full PDF export of monthly packs after UI change.

### 6.3 Duplicate functionality (Assumed)

- Overlap between New Reports, Safety Audits, Incident Report (shared template engine) — intentional but cognitively heavy.
- Assets vs PPE parallel modules — intentional duplication of patterns.

### 6.4 Validation (Verified / Assumed)

- Nest `ValidationPipe` global with transform (**Verified**).
- Upload MIME validation overly permissive (**Verified**).
- Client-side Ant Design rules vary by form (**Assumed**).

### 6.5 Calculations / PDF (Assumed)

- Invoice totals, attendance, asset analytics, monthly schedule-vs-completed charts — code present; numeric accuracy **Untested**.
- PDF generation via HTML/Puppeteer-style helpers (`convertReportLayoutPdf`, monthly PDF builder) — functionally central; regression suite recommended.

---

## 7. Commercial readiness

| Area | Status | Evidence |
|------|--------|----------|
| Subscriber registration | Weak | Basic `SignUp` / `auth/signUp`; not org+plan onboarding |
| Organisation onboarding | Missing | `organisation_id` nullable placeholder |
| Subscription / payment | Missing | No Stripe/PayPal/billing modules found |
| Multi-tenant architecture | Not ready | Single shared DB; customer_company ≠ full tenant firewall |
| Scalability | Partial | EC2 + RDS + S3 optional; deploy-fast path exists; horizontal multi-tenant not designed |
| Backup / recovery | Present | `deploy/BACKUP-EC2.cmd`, local SQL dumps under `deploy/database/` (e.g. `backup_rds_2026-12-15_1330.sql`) |

**Verdict:** Fit for **single-operator production** after Critical/High security remediation. **Not fit** for selling isolated subscriber tenants or self-serve paid plans without a dedicated tenancy + billing program.

---

## Critical issues

1. **C1** — Public `GET /v1/users/tryPassword` returns password hashes (**Verified** live).
2. **C2** — Public multipart upload endpoints (**Verified** in code).
3. **C3** — Public `common/uploadImage` and `generatePresignedUrl` (**Verified** in code; live probe shows non-401 behavior).

## High-priority issues

1. **H1–H2** — User admin APIs without reliable admin-only enforcement; client can influence user type.
2. **H3–H4** — Uploaded business documents served publicly.
3. **H5** — Inconsistent JWT/role guard coverage.
4. Consumable categories (and rating option lists) in localStorage instead of PostgreSQL.
5. Multi-tenant / billing / org onboarding gaps blocking commercial SaaS launch.

## Medium-priority issues

1. Finance module incomplete vs roadmap (quotations, POs, expenses).
2. `organisation_id` unused on assets/categories.
3. Broad upload file-type allow-list.
4. Plaintext passwords in account-creation emails.
5. Demo credential seed file still in repo.
6. Hardcoded legacy upload host URLs.
7. Frontend route security = “has token”, not “has permission”.
8. Schema patch complexity / possible missing FKs (**Assumed**).
9. UI consistency and mobile QA debt (**Assumed/Untested**).

## Low-priority issues

1. Dead/demo data files and commented controller checks (cleanup).
2. AG Grid / theme localStorage prefs (acceptable).
3. Marketing/sign-in copy polish.
4. Help content completeness (**Untested**).

---

## Affected source files and API endpoints

### Frontend (selected)

- `service_link_admin-main/src/containers/Sidebar/options.ts`
- `service_link_admin-main/src/containers/Sidebar/Sidebar.tsx`
- `service_link_admin-main/src/router.js`
- `service_link_admin-main/src/containers/consumables/index.tsx`
- `service_link_admin-main/src/components/admins/StaffRatingSelect.tsx`
- `service_link_admin-main/src/containers/staff-credentials/*`
- `service_link_admin-main/src/containers/monthly-report/*`
- `service_link_admin-main/src/containers/auth/SignUp/SignUp.tsx`
- `service_link_admin-main/src/redux/auth/*`
- `service_link_admin-main/src/library/helpers/utility.js`

### Backend (selected)

- `service_link_api-main/src/users/users.controller.ts` — especially `GET tryPassword`, user CRUD
- `service_link_api-main/src/users/users.service.ts` — `create`, `resolveUserType`, `tryPassword`
- `service_link_api-main/src/upload/upload.controller.ts` — `uploadFile`, `uploadFiles`, `import-excel`, v2 upload
- `service_link_api-main/src/common/common.controller.ts` — `uploadImage`, `generatePresignedUrl`
- `service_link_api-main/src/main.ts` — static `/public/upload/`, body limits, Swagger
- `service_link_api-main/src/auth/guards/roles.guard.ts`
- `service_link_api-main/src/staff-credentials/staff-credentials.service.ts`
- `service_link_api-main/src/monthly-reports/monthly-reports.service.ts`
- `service_link_api-main/src/invoices/invoices.service.ts`
- `service_link_api-main/src/messages/messages.service.ts`
- `service_link_api-main/src/assets/entities/asset-category.entity.ts`

### Endpoints called out

| Method | Path | Issue |
|--------|------|-------|
| GET | `/v1/users/tryPassword` | C1 open |
| POST | `/v1/uploadFile` | C2 open |
| POST | `/v1/uploadFiles` | C2 open |
| POST | `/v1/import-excel` | C2 open |
| POST | `/v2/uploadFile` | C2 open |
| POST | `/v1/common/uploadImage` | C3 open |
| POST | `/v1/common/generatePresignedUrl` | C3 open |
| GET/POST/PATCH/PUT | `/v1/users*` | H1 weak role checks |
| Static | `/public/upload/**` | H3 public files |

---

## Recommended solutions (summary)

1. **Immediate security freeze:** Delete or lock `tryPassword`; require JWT+role on every upload/presign route; stop public ACL on sensitive uploads (signed URLs / private bucket).
2. **Authorize user administration:** Service-layer `assertAdmin` on all user mutations/lists; bind created user type to server route; restore/remove commented checks.
3. **Move local business config to PostgreSQL:** Consumable categories (+ optionally rating option catalogs) with admin CRUD APIs.
4. **Document access control:** Private object storage; authorize download by user type and ownership.
5. **Tenancy program (if commercial):** Real `organisation` table, enforce `organisation_id` on all business tables, tenant-aware JWT claims, isolation tests.
6. **Billing program (if commercial):** Plan entitlements, Stripe (or equivalent), subscriber onboarding wizard.
7. **QA pack:** Authenticated role matrix (admin/staff/customer), IDOR suite, PDF smoke, mobile field camera, logout/login persistence.
8. **Hygiene:** Remove demo seed files; tighten MIME allow-list; invite-based passwords; disable Swagger in prod.

---

## Commercial launch readiness assessment

| Criterion | Ready? |
|-----------|--------|
| Single-operator production use | **Conditional** — after Critical/High security fixes |
| Multi-customer ops for one operator | **Mostly** — with isolation testing |
| Multi-subscriber SaaS | **No** |
| Paid self-serve signup | **No** |
| Compliance-grade document privacy | **No** (public upload paths) |
| Backup/restore process | **Yes** (operational scripts exist) |

**Overall:** **Not commercially launch-ready** as a multi-tenant subscription product. Security Criticals must be treated as launch blockers even for single-tenant go-live hardening.

---

## Prioritised implementation roadmap

### P0 — Security (1–2 weeks)

1. Close C1–C3 and H1–H5.
2. Add automated tests: unauthenticated upload/user endpoints must 401/403.
3. Rotate any secrets if debug endpoints were exposed beyond localhost.

### P1 — Data integrity & privacy (2–4 weeks)

1. Persist consumable categories (and similar) in PostgreSQL.
2. Private document storage + authorized download API.
3. Customer IDOR test suite for invoices, messages, reports, assets.

### P2 — Product completeness (1–2 months)

1. Finance roadmap items as needed (quotations/POs).
2. Authenticated UI regression (desktop + mobile) for all nav modules.
3. PDF/report calculation golden tests.

### P3 — Commercial SaaS (3+ months)

1. Organisation tenancy model end-to-end.
2. Subscriber onboarding + roles per org.
3. Subscription/billing + entitlement gates.
4. Per-tenant backup/restore and metering.

---

## What was not fully tested

- Authenticated browsing of every module on localhost (no login credentials used).
- Live PostgreSQL constraint/`information_schema` dump beyond entity review.
- Penetration-style IDOR with customer/staff tokens.
- Performance/load testing.
- Email deliverability and notification correctness.
- EC2 production config parity vs localhost (localhost API/UI only for runtime probes).

---

## Appendix A — Module inventory (admin nav)

**Communication:** messages, tickets, team-meeting  
**Operations:** field-photos, task-today  
**Finance & Procurement:** invoices, consumables  
**Directory:** services, companies, staff, admin-personnel, customers, sites  
**Reports & Compliance:** new-reports, safety-audits, report-faults, monthly-report, incident-report, templates  
**Staff Management:** staff-attendance, training-admin, toolbox-admin, induction, staff-credentials  
**Assets & PPE:** asset-register, ppe-management  
**Administration:** users-roles, settings, how-to  

Staff and customer menus are strict subsets (see `staffNavGroups` / `customerNavGroups`).

---

## Appendix B — Audit method notes

- Live probes: `GET http://localhost:5301/v1/users/tryPassword` → **200** + bcrypt hash; `POST generatePresignedUrl` without auth → **500** (not 401).
- Browser: `http://localhost:3001/signin` snapshot confirmed.
- No database mutations; no deploys; no code edits for remediation.

*End of audit. No implementation or deploy until approved.*
