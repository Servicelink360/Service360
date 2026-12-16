/**
 * Smoke test: Staff Credentials & Compliance — LOCAL only.
 *
 *  1) API up + admin login
 *  2) Schema tables present
 *  3) GET snapshot (categories / roles / staff / docs)
 *  4) Category create + update
 *  5) Roles save (add smoke role, persist categories, no wipe of catalogue)
 *  6) Staff upsert with roles[] (multi-role) + role change
 *  7) Doc create / soft-delete / restore / hard-delete + dismiss
 *  7b) GET /mine shape + pending filter path + purge-deleted endpoint
 *  8) Cleanup smoke artefacts
 *  9) Static UI rules (multi-select Roles; View Missing scrolls; no Set role CTA)
 *
 * Usage:
 *   node deploy/scripts/smoke-staff-credentials.js
 *   SMOKE_ADMIN_USER=... SMOKE_PASS=... node deploy/scripts/smoke-staff-credentials.js
 *
 * Never uses .env.prod / RDS.
 */
const fs = require("fs");
const path = require("path");
const http = require("http");
const https = require("https");
const { URL } = require("url");
const { Client } = require(path.resolve(__dirname, "../../service_link_api-main/node_modules/pg"));
const jwt = require(path.resolve(__dirname, "../../service_link_api-main/node_modules/jsonwebtoken"));

const API_BASE = process.env.SMOKE_API_URL || "http://localhost:5301/v1";
const ADMIN_ROOT = path.resolve(__dirname, "../../service_link_admin-main");
const SMOKE_TAG = `smoke-scr-${Date.now()}`;
const SMOKE_ROLE = `Smoke Role ${SMOKE_TAG.slice(-6)}`;
const SMOKE_CAT_NAME = `Smoke Category ${SMOKE_TAG.slice(-6)}`;

let passed = 0;
let failed = 0;
const failures = [];

function ok(name, detail) {
  passed += 1;
  console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ""}`);
}

function fail(name, detail) {
  failed += 1;
  failures.push(`${name}: ${detail}`);
  console.error(`  FAIL  ${name} — ${detail}`);
}

function assert(name, cond, detail) {
  if (cond) ok(name, detail);
  else fail(name, detail || "assertion failed");
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return false;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    const key = line.slice(0, i).trim();
    if (!process.env[key]) process.env[key] = v;
  }
  return true;
}

function loadLocalEnv() {
  const root = path.resolve(__dirname, "../../service_link_api-main");
  const loaded = loadEnvFile(path.join(root, ".env.local")) | loadEnvFile(path.join(root, ".env"));
  if (!loaded) throw new Error("Missing service_link_api-main/.env.local or .env");
  const host = (process.env.DATABASE_HOST || "").toLowerCase();
  if (host && host !== "localhost" && host !== "127.0.0.1") {
    throw new Error(`Refusing non-local DATABASE_HOST=${process.env.DATABASE_HOST}`);
  }
  const apiHost = new URL(API_BASE).hostname.toLowerCase();
  if (apiHost && apiHost !== "localhost" && apiHost !== "127.0.0.1") {
    throw new Error(`Refusing non-local SMOKE_API_URL=${API_BASE}`);
  }
}

function requestJson(method, urlStr, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const lib = u.protocol === "https:" ? https : http;
    const data = body != null ? JSON.stringify(body) : null;
    const req = lib.request(
      {
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        headers: {
          Accept: "application/json",
          ...(data
            ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) }
            : {}),
          ...headers,
        },
        timeout: 60000,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const raw = Buffer.concat(chunks).toString("utf8");
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch {
            json = { raw: raw.slice(0, 800) };
          }
          resolve({ status: res.statusCode, json });
        });
      },
    );
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("request timeout"));
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

async function tryLogin(candidates) {
  for (const c of candidates) {
    const res = await requestJson("POST", `${API_BASE}/auth/signIn`, {
      body: {
        username: c.username,
        password: c.password,
        version: "1.0.0",
        type: c.type,
        sessionId: `smoke-staff-cred-${Date.now()}`,
      },
    });
    const data = res.json?.data || {};
    const token =
      data.accessToken ||
      data.access_token ||
      data.token ||
      res.json?.accessToken ||
      res.json?.access_token;
    if ((res.status === 200 || res.status === 201) && res.json?.code === 1 && token) {
      return { token, user: data, loginAs: c };
    }
  }
  return null;
}

function readAdmin(rel) {
  return fs.readFileSync(path.join(ADMIN_ROOT, rel), "utf8");
}

function staticUiChecks() {
  console.log("\n[static] Staff credentials UI rules");
  const index = readAdmin("src/containers/staff-credentials/index.tsx");
  const css = readAdmin("src/containers/staff-credentials/staff-credentials.css");
  const api = readAdmin("src/containers/staff-credentials/credentialsApi.ts");
  const sidebar = readAdmin("src/containers/Sidebar/options.ts");

  assert(
    "sidebar Staff Credentials entry",
    /key:\s*'staff-credentials'/.test(sidebar),
    "nav key present",
  );
  assert(
    "API client uses /staff-credentials",
    /STAFF_CREDENTIALS/.test(api) && /\/roles/.test(api) && /\/staff/.test(api),
    "roles + staff endpoints",
  );
  assert(
    "Add/Edit document has multi Roles field",
    /name="roles"/.test(index) &&
      /mode="multiple"/.test(index) &&
      /Select compliance roles/.test(index),
    "roles Form.Item on document modal",
  );
  assert(
    "Add to register has Roles multi-select",
    /Add to register/.test(index) && /complianceRoleOptions/.test(index),
    "register modal role options",
  );
  assert(
    "View Missing scrolls (does not open Add)",
    /viewMissingForStaff/.test(index) &&
      !/onClick=\{\(\) => openAddForStaff\(detailStaff, gaps\[0\]\)\}/.test(index),
    "admin View Missing focuses list",
  );
  assert(
    "no Set role CTA in register Role column",
    !/Set role/.test(index),
    "register shows — not Set role",
  );
  const myCred = readAdmin("src/containers/my-credentials/index.tsx");
  assert(
    "My Credentials View Missing scrolls only",
    /const viewMissing = \(\) => \{\s*requiredRef\.current\?\.scrollIntoView\(\{ behavior: 'smooth', block: 'start' \}\);\s*\};/.test(
      myCred,
    ),
    "staff View Missing does not open upload",
  );
  assert(
    "My Credentials uses multi-role helpers",
    /requiredCategoriesForStaffRoles/.test(myCred) &&
      /staffRoleList/.test(myCred),
    "union of roles for required docs",
  );
  assert(
    "role Select portals to document.body",
    /getPopupContainer=\{\(\) => document\.body\}/.test(index),
    "dropdown not clipped by modal",
  );
  assert(
    "handleSaveRole persists via apiSaveRoles",
    /apiSaveRoles\(payload\)/.test(index) || /apiSaveRoles\(nextDraft\)/.test(index),
    "role modal saves to API",
  );
  assert(
    "ensureDefaults seed-only roles (empty table)",
    /roleCount === 0/.test(
      fs.readFileSync(
        path.resolve(__dirname, "../../service_link_api-main/src/staff-credentials/staff-credentials.service.ts"),
        "utf8",
      ),
    ),
    "roles not re-seeded on every snapshot",
  );
  assert(
    "scr-role-modal overflow visible",
    /\.scr-role-modal/.test(css) && /overflow:\s*visible/.test(css),
    "modal CSS allows Select",
  );
  assert(
    "decline modal (no window.prompt)",
    /Decline document/.test(index) &&
      /submitDecline/.test(index) &&
      !/window\.prompt/.test(index),
    "decline reason modal",
  );
  assert(
    "pending review queue",
    /Pending review/.test(index) && /pendingQueue/.test(index),
    "pending filter queue UI",
  );
  assert(
    "purge deleted docs",
    /apiPurgeDeletedDocs/.test(index) && /Clear deleted/.test(index),
    "Deleted tab purge",
  );
  assert(
    "multipart credential upload helper",
    fs.existsSync(path.join(ADMIN_ROOT, "src/containers/staff-credentials/uploadCredentialFile.ts")),
    "uploadCredentialFile.ts",
  );
  assert(
    "FileThumbnail opens non-images as links",
    /scr-thumb--file/.test(
      readAdmin("src/containers/staff-credentials/FileThumbnail.tsx"),
    ),
    "PDF/Word link thumb",
  );
  assert(
    "My credentials Sync Directory guidance",
    /Sync\s+Directory/.test(
      readAdmin("src/containers/my-credentials/index.tsx"),
    ),
    "empty register copy",
  );
}

async function main() {
  console.log(`Staff Credentials smoke — ${API_BASE}`);
  loadLocalEnv();

  const db = new Client({
    host: process.env.DATABASE_HOST || "127.0.0.1",
    port: +(process.env.DATABASE_PORT || 5432),
    user: process.env.DATABASE_USERNAME || "postgres",
    password: process.env.DATABASE_PASSWORD || "postgres",
    database: process.env.DATABASE_DB_NAME || "service360",
  });
  await db.connect();

  console.log("\n[0] API + login");
  const health = await requestJson("GET", `${API_BASE}/auth/checkUsername?username=smoke-probe`).catch(
    (e) => ({ status: 0, json: { error: e.message } }),
  );
  assert("API reachable", !!health.status, health.status ? `status=${health.status}` : health.json?.error);
  if (!health.status) {
    await db.end();
    throw new Error("API not running on localhost:5301");
  }

  const pass = process.env.SMOKE_PASS || process.env.SMOKE_PASSWORD || "123456";
  const candidates = [];
  if (process.env.SMOKE_ADMIN_USER || process.env.SMOKE_USER) {
    candidates.push({
      username: process.env.SMOKE_ADMIN_USER || process.env.SMOKE_USER,
      password: pass,
      type: +(process.env.SMOKE_TYPE || 3),
    });
  }
  candidates.push(
    { username: "helpdesk@servicelink.net.au", password: pass, type: 3 },
    { username: "helpdesk2@servicelink.net.au", password: pass, type: 3 },
    { username: "admin@servicelink.net.au", password: pass, type: 3 },
  );
  let auth = await tryLogin(candidates);
  if (!auth) {
    const admin = (
      await db.query(
        `SELECT id, username, email, full_name, type
         FROM users
         WHERE type = 3 AND (username ILIKE '%helpdesk%' OR email ILIKE '%helpdesk%' OR username ILIKE '%admin%')
         ORDER BY id
         LIMIT 1`,
      )
    ).rows[0];
    const secret = process.env.JWT_SECRET_KEY;
    if (admin && secret) {
      const token = jwt.sign(
        {
          username: admin.username || admin.email,
          sub: +admin.id,
          email: admin.email || admin.username,
          fullName: admin.full_name || "Smoke Admin",
          type: 3,
          roleIds: [],
          companyId: null,
        },
        secret,
        { expiresIn: "1h" },
      );
      auth = { token, user: admin, loginAs: { username: admin.username || admin.email, minted: true } };
    }
  }
  assert("admin auth", !!auth?.token, auth?.loginAs?.username || "no token");
  if (!auth?.token) {
    await db.end();
    throw new Error("Could not authenticate admin");
  }
  const headers = { Authorization: `Bearer ${auth.token}` };

  console.log("\n[1] Schema");
  for (const table of [
    "staff_credential_categories",
    "staff_credential_roles",
    "staff_credential_register",
    "staff_credential_docs",
  ]) {
    const r = await db.query(`SELECT to_regclass('public.${table}') AS t`);
    assert(`table ${table}`, !!r.rows[0]?.t, r.rows[0]?.t || "missing");
  }

  console.log("\n[2] Snapshot");
  const snap = await requestJson("GET", `${API_BASE}/staff-credentials`, { headers });
  const snapData = snap.json?.data || {};
  assert(
    "GET /staff-credentials",
    (snap.status === 200 || snap.status === 201) && snap.json?.code === 1,
    `status=${snap.status}`,
  );
  assert(
    "snapshot has categories",
    Array.isArray(snapData.categories) && snapData.categories.length > 0,
    `count=${(snapData.categories || []).length}`,
  );
  assert(
    "snapshot has roleRequirements",
    Array.isArray(snapData.roleRequirements),
    `count=${(snapData.roleRequirements || []).length}`,
  );
  assert("snapshot has staffList", Array.isArray(snapData.staffList), `count=${(snapData.staffList || []).length}`);
  assert("snapshot has docs", Array.isArray(snapData.docs), `count=${(snapData.docs || []).length}`);

  const beforeRoleNames = new Set((snapData.roleRequirements || []).map((r) => r.role));

  console.log("\n[3] Category create + update");
  const smokeCatSlugHint = `smoke_cat_${SMOKE_TAG.slice(-8).replace(/[^a-z0-9]/gi, "").toLowerCase()}`;
  const catRes = await requestJson("POST", `${API_BASE}/staff-credentials/categories`, {
    headers,
    body: {
      id: smokeCatSlugHint,
      name: SMOKE_CAT_NAME,
      documents: "Smoke test category — safe to delete",
    },
  });
  const smokeCat = catRes.json?.data;
  assert(
    "POST category",
    (catRes.status === 200 || catRes.status === 201) && catRes.json?.code === 1 && smokeCat?.id,
    smokeCat?.id || catRes.json?.message || `status=${catRes.status}`,
  );
  let smokeCatSlug = smokeCat?.id;
  if (smokeCatSlug) {
    const upd = await requestJson(
      "PATCH",
      `${API_BASE}/staff-credentials/categories/${encodeURIComponent(smokeCatSlug)}`,
      { headers, body: { documents: "Updated smoke docs" } },
    );
    assert(
      "PATCH category",
      (upd.status === 200 || upd.status === 201) && upd.json?.code === 1,
      upd.json?.data?.documents || upd.json?.message,
    );
  }

  console.log("\n[4] Roles save (add smoke role, keep existing)");
  const baseCats = (snapData.categories || []).map((c) => c.id).filter(Boolean);
  const catIdsForRole = smokeCatSlug
    ? [smokeCatSlug, ...baseCats.slice(0, 2)]
    : baseCats.slice(0, 3);
  const nextRoles = [
    ...(snapData.roleRequirements || []).map((r) => ({
      role: r.role,
      categoryIds: [...(r.categoryIds || [])],
      enforced: r.enforced !== false,
    })),
    { role: SMOKE_ROLE, categoryIds: catIdsForRole, enforced: true },
  ];
  const rolesRes = await requestJson("PUT", `${API_BASE}/staff-credentials/roles`, {
    headers,
    body: { roleRequirements: nextRoles },
  });
  const savedRoles = rolesRes.json?.data || [];
  assert(
    "PUT roles",
    (rolesRes.status === 200 || rolesRes.status === 201) && rolesRes.json?.code === 1,
    `count=${savedRoles.length}`,
  );
  assert(
    "smoke role present",
    savedRoles.some((r) => r.role === SMOKE_ROLE),
    SMOKE_ROLE,
  );
  assert(
    "existing roles retained",
    [...beforeRoleNames].every((n) => savedRoles.some((r) => r.role === n)),
    `kept=${beforeRoleNames.size}`,
  );
  const smokeRoleRow = savedRoles.find((r) => r.role === SMOKE_ROLE);
  assert(
    "smoke role categories persisted",
    smokeRoleRow &&
      Array.isArray(smokeRoleRow.categoryIds) &&
      smokeRoleRow.categoryIds.includes(smokeCatSlug || catIdsForRole[0]),
    JSON.stringify(smokeRoleRow?.categoryIds || []),
  );

  // Edit smoke role categories only (same name)
  const editedRoles = savedRoles.map((r) =>
    r.role === SMOKE_ROLE
      ? { ...r, categoryIds: smokeCatSlug ? [smokeCatSlug] : r.categoryIds.slice(0, 1), enforced: true }
      : { role: r.role, categoryIds: [...(r.categoryIds || [])], enforced: r.enforced !== false },
  );
  const editRes = await requestJson("PUT", `${API_BASE}/staff-credentials/roles`, {
    headers,
    body: { roleRequirements: editedRoles },
  });
  const edited = (editRes.json?.data || []).find((r) => r.role === SMOKE_ROLE);
  assert(
    "edit role categories stick",
    editRes.json?.code === 1 &&
      edited &&
      edited.categoryIds.length === (smokeCatSlug ? 1 : edited.categoryIds.length) &&
      (!smokeCatSlug || edited.categoryIds[0] === smokeCatSlug),
    JSON.stringify(edited?.categoryIds || []),
  );

  console.log("\n[5] Staff upsert + multi-role assign");
  const staffUser = (
    await db.query(
      `SELECT id, full_name FROM users WHERE type = 2 ORDER BY id LIMIT 1`,
    )
  ).rows[0];
  assert("directory staff exists", !!staffUser, staffUser ? `id=${staffUser.id}` : "no type=2 users");
  let smokeStaffId = staffUser ? +staffUser.id : null;
  let createdDocId = null;
  const secondRole =
    (snapData.roleRequirements || []).map((r) => r.role).find((n) => n && n !== SMOKE_ROLE) ||
    null;

  if (smokeStaffId) {
    const multiRoles = secondRole ? [SMOKE_ROLE, secondRole] : [SMOKE_ROLE];
    const upsert = await requestJson("POST", `${API_BASE}/staff-credentials/staff`, {
      headers,
      body: {
        staffId: smokeStaffId,
        staffName: staffUser.full_name || `Staff ${smokeStaffId}`,
        roles: multiRoles,
      },
    });
    const returnedRoles = upsert.json?.data?.roles || [];
    assert(
      "POST staff with roles[]",
      (upsert.status === 200 || upsert.status === 201) &&
        upsert.json?.code === 1 &&
        upsert.json?.data?.role === SMOKE_ROLE &&
        Array.isArray(returnedRoles) &&
        multiRoles.every((r) => returnedRoles.includes(r)),
      JSON.stringify(upsert.json?.data || upsert.json?.message),
    );

    const upsert2 = await requestJson("POST", `${API_BASE}/staff-credentials/staff`, {
      headers,
      body: {
        staffId: smokeStaffId,
        staffName: staffUser.full_name || `Staff ${smokeStaffId}`,
        roles: [],
      },
    });
    assert(
      "clear staff roles",
      upsert2.json?.code === 1 &&
        !(upsert2.json?.data?.roles || []).length &&
        !upsert2.json?.data?.role,
      JSON.stringify(upsert2.json?.data || {}),
    );

    const upsert3 = await requestJson("POST", `${API_BASE}/staff-credentials/staff`, {
      headers,
      body: {
        staffId: smokeStaffId,
        staffName: staffUser.full_name || `Staff ${smokeStaffId}`,
        roles: [SMOKE_ROLE],
      },
    });
    assert(
      "re-assign staff roles",
      upsert3.json?.code === 1 &&
        upsert3.json?.data?.role === SMOKE_ROLE &&
        (upsert3.json?.data?.roles || []).includes(SMOKE_ROLE),
      JSON.stringify(upsert3.json?.data || {}),
    );

    console.log("\n[6] Document lifecycle");
    const categoryForDoc =
      smokeCatSlug ||
      (snapData.categories || [])[0]?.id ||
      "driver_licence";
    const docRes = await requestJson("POST", `${API_BASE}/staff-credentials/docs`, {
      headers,
      body: {
        staffId: smokeStaffId,
        category: categoryForDoc,
        details: SMOKE_TAG,
        status: "pending_verification",
      },
    });
    createdDocId = docRes.json?.data?.id ? String(docRes.json.data.id) : null;
    assert(
      "POST doc",
      docRes.json?.code === 1 && createdDocId,
      createdDocId || docRes.json?.message,
    );

    if (createdDocId) {
      const soft = await requestJson(
        "POST",
        `${API_BASE}/staff-credentials/docs/${encodeURIComponent(createdDocId)}/delete`,
        { headers },
      );
      assert("soft-delete doc", soft.json?.code === 1, soft.json?.message);

      const restore = await requestJson(
        "POST",
        `${API_BASE}/staff-credentials/docs/${encodeURIComponent(createdDocId)}/restore`,
        { headers },
      );
      assert("restore doc", restore.json?.code === 1, restore.json?.message);

      const hard = await requestJson(
        "DELETE",
        `${API_BASE}/staff-credentials/docs/${encodeURIComponent(createdDocId)}`,
        { headers },
      );
      assert("hard-delete doc", hard.json?.code === 1, hard.json?.message);
      createdDocId = null;
    }

    // Hard-delete empty missing placeholder → must dismiss (not recreate on snapshot)
    const snapBefore = await requestJson("GET", `${API_BASE}/staff-credentials`, {
      headers,
    });
    const placeholder = (snapBefore.json?.data?.docs || []).find(
      (d) =>
        d.staffId === smokeStaffId &&
        d.status === "missing" &&
        !d.attachmentUrl &&
        !d.deletedAt,
    );
    if (placeholder?.id) {
      const hardMiss = await requestJson(
        "DELETE",
        `${API_BASE}/staff-credentials/docs/${encodeURIComponent(placeholder.id)}`,
        { headers },
      );
      assert(
        "hard-delete missing placeholder",
        hardMiss.json?.code === 1,
        hardMiss.json?.message,
      );
      const snapAfter = await requestJson("GET", `${API_BASE}/staff-credentials`, {
        headers,
      });
      const recreated = (snapAfter.json?.data?.docs || []).some(
        (d) =>
          d.staffId === smokeStaffId &&
          d.category === placeholder.category &&
          d.status === "missing" &&
          !d.attachmentUrl &&
          !d.deletedAt,
      );
      assert(
        "hard-deleted missing stays dismissed",
        !recreated,
        `category=${placeholder.category}`,
      );
      const staffAfter = (snapAfter.json?.data?.staffList || []).find(
        (s) => s.staffId === smokeStaffId,
      );
      assert(
        "dismissedCategorySlugs returned on staff",
        Array.isArray(staffAfter?.dismissedCategorySlugs) &&
          staffAfter.dismissedCategorySlugs.includes(placeholder.category),
        JSON.stringify(staffAfter?.dismissedCategorySlugs || []),
      );
    } else {
      ok("hard-delete missing placeholder", "skipped — no placeholder after role sync");
    }

    console.log("\n[6b] /mine + pending + purge-deleted");
    const mine = await requestJson("GET", `${API_BASE}/staff-credentials/mine`, {
      headers,
    });
    // Admin calling /mine may be empty staff profile — endpoint must succeed
    assert(
      "GET /mine",
      (mine.status === 200 || mine.status === 201) && mine.json?.code === 1,
      `status=${mine.status} code=${mine.json?.code}`,
    );
    assert(
      "GET /mine has categories",
      Array.isArray(mine.json?.data?.categories),
      `cats=${(mine.json?.data?.categories || []).length}`,
    );

    const pendingSnap = await requestJson("GET", `${API_BASE}/staff-credentials`, {
      headers,
    });
    const pendingDocs = (pendingSnap.json?.data?.docs || []).filter(
      (d) => d.status === "pending_verification" && !d.deletedAt,
    );
    assert(
      "pending docs enumerable from snapshot",
      Array.isArray(pendingSnap.json?.data?.docs),
      `pending=${pendingDocs.length}`,
    );

    const purge = await requestJson(
      "POST",
      `${API_BASE}/staff-credentials/docs/purge-deleted`,
      { headers },
    );
    assert(
      "POST docs/purge-deleted",
      (purge.status === 200 || purge.status === 201) && purge.json?.code === 1,
      purge.json?.message || `code=${purge.json?.code}`,
    );
  }

  console.log("\n[7] Cleanup smoke role + category");
  const cleanupRoles = (editRes.json?.data || savedRoles)
    .filter((r) => r.role !== SMOKE_ROLE)
    .map((r) => ({
      role: r.role,
      categoryIds: [...(r.categoryIds || [])],
      enforced: r.enforced !== false,
    }));
  const cleanRoles = await requestJson("PUT", `${API_BASE}/staff-credentials/roles`, {
    headers,
    body: { roleRequirements: cleanupRoles },
  });
  assert(
    "remove smoke role",
    cleanRoles.json?.code === 1 &&
      !(cleanRoles.json?.data || []).some((r) => r.role === SMOKE_ROLE),
    `roles=${(cleanRoles.json?.data || []).length}`,
  );

  if (smokeStaffId) {
    await requestJson("POST", `${API_BASE}/staff-credentials/staff`, {
      headers,
      body: {
        staffId: smokeStaffId,
        staffName: staffUser.full_name || `Staff ${smokeStaffId}`,
        roles: [],
      },
    });
  }

  if (smokeCatSlug) {
    const delCat = await requestJson(
      "DELETE",
      `${API_BASE}/staff-credentials/categories/${encodeURIComponent(smokeCatSlug)}`,
      { headers },
    );
    assert(
      "delete smoke category",
      delCat.json?.code === 1 || /in use|not found/i.test(String(delCat.json?.message || "")),
      delCat.json?.message || `code=${delCat.json?.code}`,
    );
  }

  if (createdDocId) {
    await requestJson(
      "DELETE",
      `${API_BASE}/staff-credentials/docs/${encodeURIComponent(createdDocId)}`,
      { headers },
    ).catch(() => {});
  }

  staticUiChecks();

  await db.end();

  console.log(`\nStaff credentials smoke: ${passed} passed, ${failed} failed`);
  if (failures.length) {
    console.error("\nFailures:");
    for (const f of failures) console.error(`  - ${f}`);
  }
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
