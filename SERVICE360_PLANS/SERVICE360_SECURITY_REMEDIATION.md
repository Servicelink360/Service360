# Service360 — Security Remediation (Phase 1)

**Status:** In progress on **localhost only** (no EC2 deploy)  
**Source:** `SERVICE360_AUDIT.md` Critical/High findings  
**Rule:** Localhost first. No production deploy without approval.  
**Started:** 16 Dec 2026 — user approved (“do it” / localhost only).

---

## 1. Working-tree protection (Phase 1.1)

### Verified state (15 Dec 2026)

| Item | Detail |
|------|--------|
| HEAD | `main` / `4570fe5` = `origin/main` |
| Dirty paths | admin: admins, admin-personnel, companies, job-sites, new-reports, schedule-tasks, services; api: util.ts, user-tasks, staff.entity, users.service, template.html, `.env`, `.env.prod` |
| Secrets risk | `.env` / `.env.prod` modified — **do not commit** |
| DB backup | `deploy/database/backup_rds_2026-12-15_1330.sql` |
| Restore drill | **Not Started** |

### Proposed actions (approval required)

1. Create `wip/pre-security-preserve` and commit **non-secret** WIP only (or stash).
2. Leave `.env*` uncommitted; document any required env vars in checklist (no secret values in git).
3. Create `security/phase-1-remediation` from clean `main`.
4. Restore-test the 15 Dec dump on a **scratch** Postgres instance; record result in `SERVICE360_TEST_RESULTS.md` as `TEST-BACKUP-001`.

---

## 2. Issue register

### SEC-C1 — Public tryPassword endpoint

| Field | Value |
|-------|-------|
| Priority | Critical |
| Module | Users / Auth |
| Status | Not Started |
| Description | `GET /v1/users/tryPassword` returns bcrypt hash of hardcoded password without auth |
| Evidence | Live localhost 200 + hash; `users.controller.ts`, `users.service.ts` `tryPassword` |
| Endpoints | `GET /v1/users/tryPassword` |
| Solution | Delete endpoint (preferred) or guard with admin + `MODE=DEV` only |
| Dependencies | None |
| Tests | Unauthenticated request must 404/401 |
| Risks | Endpoint may exist on EC2 today — rotate assumptions after fix |

### SEC-C2 — Unauthenticated upload / Excel import

| Field | Value |
|-------|-------|
| Priority | Critical |
| Module | Upload |
| Status | Not Started |
| Description | `uploadFile`, `uploadFiles`, `import-excel`, v2 `uploadFile` lack JWT |
| Evidence | `upload.controller.ts` — only `geo/reverse` has `@UseGuards(JwtAuthGuard)` |
| Endpoints | `POST /v1/uploadFile`, `/v1/uploadFiles`, `/v1/import-excel`, `POST /v2/uploadFile` |
| Solution | `@UseGuards(JwtAuthGuard)` (+ Roles where needed) on every mutating upload route |
| Dependencies | SEC-G1 global guard design |
| Tests | Unauth upload → 401; auth staff/admin → allowed per policy |
| Risks | Any anonymous client integrations break — search admin for naked upload calls |

### SEC-C3 — Unauthenticated common upload helpers

| Field | Value |
|-------|-------|
| Priority | Critical |
| Module | Common |
| Status | Not Started |
| Description | `uploadImage`, `generatePresignedUrl` unguarded |
| Evidence | `common.controller.ts`; live presign without JWT returned 500 not 401 |
| Endpoints | `POST /v1/common/uploadImage`, `POST /v1/common/generatePresignedUrl` |
| Solution | Require JWT; validate body; restrict key prefixes |
| Dependencies | SEC-G1 |
| Tests | Unauth → 401 |

### SEC-H1 — User admin APIs without reliable admin enforcement

| Field | Value |
|-------|-------|
| Priority | High |
| Module | Users |
| Status | Not Started |
| Description | Commented admin checks on list/create/update/status/resetPassword |
| Evidence | `users.controller.ts` commented `UnauthorizedException` blocks |
| Endpoints | `GET/POST /v1/users`, `PATCH /v1/users/:id`, `PUT changeStatus`, `PUT resetPassword`, etc. |
| Solution | `@Roles(userType.ADMIN)` + service `assertAdmin`; never trust UI alone |
| Dependencies | SEC-H2 |
| Tests | Staff/customer token → 403 on admin user ops |

### SEC-H2 — Client-controlled user type / privilege escalation

| Field | Value |
|-------|-------|
| Priority | High |
| Module | Users |
| Status | Not Started |
| Description | `resolveUserType(body)` lets client set ADMIN/STAFF/CUSTOMER; create ignores route type param |
| Evidence | `users.service.ts` `create`, `resolveUserType` |
| Solution | Server forces type from route (`createUser`→STAFF, `POST /users`→ADMIN or explicit DTO policy); strip elevation fields from non-platform callers |
| Dependencies | SEC-H1 |
| Tests | Authenticated staff cannot create admin via body.type |

### SEC-H3 / SEC-H4 — Public sensitive file storage

| Field | Value |
|-------|-------|
| Priority | High |
| Module | Upload / Credentials / Reports |
| Status | Not Started |
| Description | `/public/upload/**` served statically without auth; credential docs use public paths |
| Evidence | `main.ts` `useStaticAssets`; staff-credentials attachment URLs |
| Solution | See §3 Secure document storage design |
| Dependencies | Backup restore verified; dual-read migration |
| Tests | Unauth GET of sensitive object → 401/403; authorised download works |

### SEC-H5 — No global JWT default-deny

| Field | Value |
|-------|-------|
| Priority | High |
| Module | Auth |
| Status | Not Started |
| Description | Guards per-route; easy to forget |
| Evidence | No `APP_GUARD` JwtAuthGuard in `app.module.ts` |
| Solution | Register global `JwtAuthGuard`; mark public routes with `@Public()` |
| Dependencies | Inventory of auth/login/forgot/reset/personnel-fault/marketing APIs |
| Tests | Random authenticated route still works; unmarked private route without token → 401 |

### SEC-M1 — Frontend route ACL

| Field | Value |
|-------|-------|
| Priority | Medium |
| Module | Admin router |
| Status | Not Started |
| Description | `PrivateRoute` only checks token presence |
| Solution | Phase 1: block obvious admin paths for non-admin; full matrix in Phase 4 |
| Dependencies | SEC-H1 |

### SEC-M2 — Weak upload allow-list

| Field | Value |
|-------|-------|
| Priority | Medium |
| Module | Upload |
| Status | Not Started |
| Description | `imageFileFilter` allows dll/evtx/dat/etc. |
| Evidence | `helpers/util.ts` |
| Solution | Strict allow-list + magic-byte check; max size; block path traversal in filenames |

### SEC-M3 — Swagger / debug in production

| Field | Value |
|-------|-------|
| Priority | Medium |
| Module | API bootstrap |
| Status | Not Started |
| Description | Swagger mounted (obscure path when not DEV) |
| Solution | Disable unless `SWAGGER_ENABLED=true`; never expose tryPassword |

### SEC-M4 — Plaintext password emails

| Field | Value |
|-------|-------|
| Priority | Medium |
| Module | Users / Mail |
| Status | Not Started |
| Description | Create-user email includes raw password |
| Evidence | `users.service.ts` SendMail HTML |
| Solution | Single-use expiring invite token → set-password page; invalidate sessions on reset |

### SEC-M5 — Rate limiting

| Field | Value |
|-------|-------|
| Priority | Medium |
| Module | Auth / Upload |
| Status | Not Started |
| Description | No auth/upload rate limits observed |
| Solution | Fastify/Nest throttle on login, forgot-password, upload; prefer Redis store if available |

### SEC-M6 — Redis session review

| Field | Value |
|-------|-------|
| Priority | Medium |
| Module | Auth / Redis |
| Status | Not Started |
| Description | Confirm whether JWT is stateless-only or Redis-backed denylist/refresh |
| Solution | Document current model; add refresh rotation + logout denylist if missing |
| Dependencies | Code inspection of auth + redis modules |

---

## 3. Proposed design (implement after approval)

### 3.1 Default-deny JWT

```
APP_GUARD → JwtAuthGuard
@Public() on: signIn, refresh (if any), forgot/reset/verify, requestSignUp/signUp (until Phase 11 policy),
              personnel-fault token routes, health (if any), intentionally public marketing APIs only
```

Compatibility: NestJS Reflector pattern already used by `RolesGuard` — mirror for `@Public()`.

### 3.2 Upload security

1. Guard all upload controllers.
2. Replace permissive filter with allow-list: images, pdf, doc/docx, xls/xlsx, common video for field capture as product requires.
3. Verify file signatures (magic bytes) server-side.
4. Cap size (align with 50MB parser but lower per-route where sensible).
5. Store as UUID keys under org-scoped prefixes (org id nullable until Phase 3).
6. Malware scanning: document as Phase 1.5 optional (ClamAV/S3 AV) — **Blocked** until infra choice approved.

### 3.3 Secure document storage

**Goal:** Sensitive docs not world-readable; branding assets remain public.

| Class | Examples | Access |
|-------|----------|--------|
| Public | Logos, marketing images | Keep `/public/upload/branding/**` or CDN |
| Private | Police checks, licences, certificates, invoices, incident/report photos, PPE/asset docs | Auth download API or short-lived signed URL |

**Migration (safe, dual-read):**

1. Backup DB + upload volume.
2. Add `files` (or extend metadata) table: id, storage_key, visibility, owner refs, checksum, created_by.
3. New uploads → private store (S3 private ACL or non-static local path behind API).
4. Existing sensitive URLs: map path → authorised proxy `GET /v1/files/:id` or signed GET.
5. Dual-read period: proxy accepts legacy path lookup.
6. Cut over static serve to branding-only prefix.
7. Do not delete objects until verification.

Preserve DB attachment URL fields by rewriting to file ids or keeping path with auth gate.

### 3.4 User administration

| Operation | Server rule |
|-----------|-------------|
| List/create/edit/delete/restore users | Admin (Phase 1); later org-scoped admin |
| changeStatus / resetPassword / assign roles | Admin |
| User type | Forced by endpoint/policy; strip body.type elevation |
| Permissions | Never accept client permission arrays as authority |

### 3.5 Password / secrets

- Invite link + set password; no plaintext password in email.
- Review bcrypt + `PASSWORD_SALT` usage (already hashed).
- Session invalidation on password change.
- Restrict Swagger; remove debug endpoints.
- If tryPassword was reachable beyond localhost, plan credential rotation (**Assumed** risk — confirm with ops).

### 3.6 Rate limiting

- Login / forgot-password: strict.
- Upload: per-user quotas.
- Prefer Redis-backed limiter when Redis is already deployed (`deploy-redis-1` on EC2).

---

## 4. Dependencies / order of implementation

1. Preserve WIP + branch (`SEC-TREE`).
2. Backup restore drill (`TEST-BACKUP-001`).
3. SEC-C1 (quick win).
4. SEC-G1 / SEC-H5 global JWT + `@Public()` inventory.
5. SEC-C2, SEC-C3.
6. SEC-H1, SEC-H2.
7. SEC-M2 upload validation.
8. SEC-H3/H4 document privacy (largest; staged).
9. SEC-M4 invites; SEC-M3 Swagger; SEC-M5 rate limits; SEC-M6 Redis review.
10. SEC-M1 light frontend route guards.

---

## 5. Explicit non-goals for Phase 1

- Organisation tenancy schema (Phase 3).
- Fine-grained permission matrix UI (Phase 4).
- Stripe (Phase 11).
- UI redesign (Phase 8).
- Deploy to EC2.

---

## 6. Approval checkpoint

**Please approve** before coding:

1. Branch strategy (preserve WIP + `security/phase-1-remediation`).
2. Global JWT default-deny + `@Public()` allow-list approach.
3. Private file proxy / signed URL approach (vs remaining public with obscurity — **not acceptable**).
4. Delete vs DEV-only for `tryPassword` (recommendation: **delete**).
5. Whether malware scanning is in-scope for Phase 1 or deferred.

After approval, implementation proceeds on localhost only; results go to `SERVICE360_TEST_RESULTS.md`.
