# Service360 — UI Standards (Phase 8) and PDF chrome (Phase 9)

**Status:** Standards draft — apply after security/data gates; incremental adoption OK  
**Constraint:** Preserve global sidebar group structure (Communication → … → Admin / Help).

---

## 1. Design tokens

| Token | Value |
|-------|-------|
| Primary green | `#146438` |
| Dark green | `#083D29` |
| Light green | `#E5F3EA` |
| Page background | `#F5F7F6` |
| Border | `#DCE5DF` |

Reusable patterns: page headers, summary cards, tables, tabs, filters, buttons, forms, modals, dropdowns, status pills, icons, empty/loading/error states.

Avoid introducing a second unrelated palette in new screens.

---

## 2. Tables

- Preserve original columns unless explicitly approved.
- Compact rows; consistent headers; sort/search/filter; pagination.
- Horizontal scroll on small screens when needed.
- Compact primary actions; **⋯** menu for secondary actions.

---

## 3. Mobile (≥320px)

- Reduce nested cards and excess padding.
- Compact KPI strips; responsive cards.
- Single-row tabs where practical; bottom-sheet modals; sticky footers.
- Touch targets ≥44px; clear uploads and date fields.
- Preserve permissions and feature parity.

**Camera:** Do not change capture path — see workspace field-camera rules.

---

## 4. Icons

- Central registry (extend Sidebar / service icon registry — `MOD-DIR-3`).
- Same service icon everywhere that service appears.
- Distinguish View / Email / Read / Unread / PDF meanings; tooltips + aria-labels.

---

## 5. PDF standard (Phase 9)

Required chrome: logo, company details, title, sections, tables, status, photos, signatures, submitter user id, report id, page numbers, headers/footers, A4.

Rules:

- No clipped/overlapping content.
- Support long text and many photos.
- Use real uploads and signatures — **never fabricate evidence**.
- Privacy filters on compliance/credential exports.

Monthly reports: keep inspection grids, counts, clickable links, schedule vs completed, quality, charts, customer visibility (recent layout work is baseline).

Asset / PPE / staff compliance report catalogs listed in master plan §Phase 9.

---

## 6. Issues

| ID | Priority | Status | Description |
|----|----------|--------|-------------|
| UI-1 | Medium | Not Started | Token CSS variables + shared components |
| UI-2 | Medium | Not Started | Table density pass on top modules |
| UI-3 | Medium | Not Started | Mobile pass per nav module |
| UI-4 | Medium | Not Started | PDF chrome template shared helper |
| UI-5 | Low | Not Started | Icon meaning audit |
