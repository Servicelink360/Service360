# Service360 — Deployment Checklist

**Rule:** Deploy only after **explicit approval**. Follow EC2 fast-deploy — never full Docker rebuild on server.

---

## 1. Architecture reminders (workspace)

| Do | Do not |
|----|--------|
| Build off-server (`deploy/PUSH-CHANGED.cmd` / `deploy-changed.ps1`) | `docker compose build` on EC2 |
| Ship `dist/` (API) / `build/` (admin) only | `git reset --hard` as deploy |
| `ec2-apply-artifacts.sh` + container restart | React/npm compile on EC2 |
| Target only changed service (api/admin) | Enable disabled full rebuild cron |

Server: `13.55.122.55`, `/opt/app`, branch `main`, containers `deploy-api-1` (:5301), `deploy-admin-1` (:80).

---

## 2. Pre-deploy gate

| Step | Owner | Done |
|------|-------|------|
| Phase suite + regression pack PASS in `SERVICE360_TEST_RESULTS.md` | Dev | ☐ |
| Phase issues Implemented + Verified with tests | Dev | ☐ |
| Unrelated WIP not included | Dev | ☐ |
| `.env` secrets not committed | Dev | ☐ |
| RDS backup taken (`BACKUP-EC2` / `backup-database-ec2.ps1`) | Dev/Ops | ☐ |
| Backup restore drill on scratch (if schema migration) | Dev | ☐ |
| Migration + rollback scripts reviewed | Dev | ☐ |
| Localhost smoke (login, upload auth, one admin + one staff path) | Dev | ☐ |
| **Written approval to deploy** | Product owner | ☐ |

---

## 3. Database migration deploy (when applicable)

1. Announce maintenance window if needed.  
2. Fresh backup → note filename in release notes.  
3. Apply forward migration on RDS (via approved jump/EC2 script — not ad-hoc).  
4. Verify row counts / org backfill checks.  
5. Deploy API that understands new schema.  
6. Deploy admin if UI depends on API.  
7. Smoke production.  
8. Keep rollback SQL ready for **expand-contract** reverse steps.

**Never** delete business rows as part of “cleanup” without approved purge.

---

## 4. Application deploy commands

```bat
REM From repo root, after approval:
deploy\PUSH-CHANGED.cmd
REM or: deploy\PUSH-CHANGED.cmd with -Target api|admin if script supports it
```

Confirm containers healthy after restart.

---

## 5. Post-deploy

| Check | Pass |
|-------|------|
| API health | ☐ |
| Admin load + sign-in | ☐ |
| Unauth upload still 401 | ☐ |
| tryPassword absent/denied | ☐ |
| One credential/doc download authorised | ☐ |
| No error spike in logs | ☐ |

Record results in `SERVICE360_TEST_RESULTS.md` with environment **production**.

---

## 6. Rollback

| Layer | Action |
|-------|--------|
| Admin UI | Redeploy previous `build/` artifact tarball |
| API | Redeploy previous `dist/` artifact; restart `deploy-api-1` |
| DB | Run rollback migration **only if** forward migration applied; restore from backup only as last resort |

---

## 7. Phase 1 note

**No production deploy planned** for Phase 1 until:

1. Security issues Verified on localhost.  
2. Backup restore drill complete.  
3. Explicit approval granted.
