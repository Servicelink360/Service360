# Service360 — Commercial Launch Readiness

**Overall:** **Not ready** for multi-subscriber SaaS launch (per `SERVICE360_AUDIT.md`).  
**Checklist progress:** **0 / 13**

Launch Phase 11 only after Phase 1 security and Phase 3 organisation isolation are **Verified** in `SERVICE360_TEST_RESULTS.md`.

---

## 1. Launch checklist

| # | Criterion | Status | Blocking phase | Evidence |
|---|-----------|--------|----------------|----------|
| 1 | Critical security vulnerabilities resolved | ☐ | Phase 1 | SEC-C* Verified |
| 2 | Sensitive documents protected | ☐ | Phase 1 | SEC-H3/H4 Verified |
| 3 | Permanent business data stored in PostgreSQL | ☐ | Phase 2 | DB-L* Verified |
| 4 | Subscriber organisation isolation verified | ☐ | Phase 3 | TEST-TEN-* PASS |
| 5 | Customer and staff permissions verified | ☐ | Phase 4–5 | PERM + portal tests |
| 6 | Existing Servicelink records migrated safely | ☐ | Phase 3 | Backfill report |
| 7 | Asset and PPE transactions tested | ☐ | Phase 6 | Stock/txn tests |
| 8 | Desktop and mobile workflows tested | ☐ | Phase 8 / 12 | UI test pack |
| 9 | PDF and financial calculations verified | ☐ | Phase 7 / 9 | Golden tests |
| 10 | Backup restoration tested | ☐ | Ongoing | TEST-BACKUP-001 |
| 11 | Subscriber onboarding implemented | ☐ | Phase 11 | Onboarding E2E |
| 12 | Subscription and billing tested | ☐ | Phase 11 | Webhook + entitlement tests |
| 13 | Production deployment approved | ☐ | Phase 12 | Written approval |

---

## 2. Phase 11 scope (do not start early)

### Onboarding

Organisation registration, email verification, owner account, company details, branding, initial config, staff/customer invites, plan selection.

### Billing

Evaluate **Stripe Billing** (or approved equivalent): monthly/annual, trials, upgrades/downgrades, cancel, payment failure, history, tax invoices, entitlements, usage limits.

Rules:

- No raw card storage.
- Verify webhook signatures; idempotent operations.
- Enforce entitlements on backend.
- **Do not hardcode prices** until approved.

### Platform administration

Restricted console: subscribers, subscription/billing status, usage, health, support, suspension, audit. Access to subscriber data must be justified and audited.

---

## 3. Commercial risks if launched early

1. Unauthenticated upload / public document URLs → regulatory and trust failure.
2. Privilege escalation via user APIs → tenant takeover risk.
3. No org isolation → cross-customer data leakage when second subscriber onboarded.
4. localStorage business config → support chaos and “lost settings”.
5. No billing entitlements → revenue leakage.

---

## 4. Recommended go-live path

1. Complete Phase 1 → optional **hardened single-tenant** production (still requires deploy approval).  
2. Complete Phases 2–3 → internal multi-org pilot.  
3. Complete Phases 4–5, 11 → external SaaS launch candidate.  
4. Checklist 13/13 + written approval → production SaaS cutover.
