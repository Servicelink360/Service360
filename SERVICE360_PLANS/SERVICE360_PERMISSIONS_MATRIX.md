# Service360 — Permissions Matrix (Phase 4)

**Status:** Target design — **Not Started** (compatibility layer first)  
**Rule:** Backend enforces permissions; sidebar is UX only.  
**Compliance roles** (Cleaner, Driver, …) ≠ login/admin roles.

---

## 1. Platform / login roles (target)

| Role | Scope |
|------|-------|
| Platform Super Administrator | All subscribers (audited support) |
| Organisation Owner | One subscriber org; billing + settings |
| Organisation Administrator | Org operations |
| Operations Manager | Ops / scheduling / approvals |
| Supervisor | Team oversight, limited admin |
| Staff | Assigned work only |
| Customer Administrator | Own customer company |
| Customer Personnel | Limited portal |
| Authorised Customer Staff | Customer-employed field (Phase 5) |

Preserve mapping from existing types:

| Legacy `userType` | Interim mapping |
|-------------------|-----------------|
| 3 Admin | Org Admin / Owner (single-tenant today) |
| 2 Staff | Staff |
| 1 Customer | Customer Administrator (refine personnel vs admin later) |

Configurable org-level custom roles allowed after core matrix ships.

---

## 2. Permission verbs

View, Create, Edit, Delete, Restore, Approve, Verify, Reject, Assign, Download, Export, Manage settings — at **module** and **resource** level (own / assigned site / assigned company / org).

---

## 3. Default access matrix (commercial)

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
| Staff Credentials | Restricted support | Authorised | Own (no self-approve) | Authorised own staff |
| Reports | Restricted support | Own | Authorised | Own |
| Invoices | Restricted support | Own | Restricted | Own |
| Subscription | Manage platform | Own | No | No |

---

## 4. Compliance roles (separate)

Examples: Cleaner, Supervisor, Driver, Technician, Gardener, Team Leader + custom per org.

- Drive training / credential / PPE **requirements**.
- Must **not** grant application administration.
- Unique name per organisation.
- Staff cannot approve their own credentials (Phase 6 rule).

---

## 5. Phase 1 interim controls

Until Phase 4 ships:

1. Enforce legacy `userType` with `RolesGuard` on admin APIs (SEC-H1).
2. Never trust client type/flags (SEC-H2).
3. Light frontend route blocking for admin paths (SEC-M1).

---

## 6. Issues

| ID | Priority | Status | Description |
|----|----------|--------|-------------|
| PERM-1 | High | Not Started | Permission catalog table + checks |
| PERM-2 | High | Not Started | Map legacy types → roles |
| PERM-3 | Medium | Not Started | Site/company grant tables |
| PERM-4 | Medium | Not Started | Compliance role uniqueness per org |
| PERM-5 | High | Not Started | Credential self-approve forbidden |
