/**
 * Smoke: integrity fixes (auth roles, attendance, Sydney TZ, soft-delete).
 * LOCAL API + LOCAL DB only — never .env.prod / RDS.
 *
 *  1) Static: RolesGuard, Sydney helpers, purge contract, admin PURGE wiring
 *  2) API up + admin auth
 *  3) Staff token denied on admin mutations / purge / attendance getUsers
 *  4) Attendance orderBy allowlist (injection-ish query still OK)
 *  5) Soft-delete: second DELETE on soft-deleted row does not purge
 *  6) Sydney offset in December is DST (+11)
 *
 * Usage:
 *   node deploy/scripts/smoke-integrity-fixes.js
 *   SMOKE_ADMIN_USER=... SMOKE_PASS=... node deploy/scripts/smoke-integrity-fixes.js
 */
const fs = require("fs");
const path = require("path");
const http = require("http");
const https = require("https");
const { URL } = require("url");
const { Client } = require(path.resolve(__dirname, "../../service_link_api-main/node_modules/pg"));
const jwt = require(path.resolve(__dirname, "../../service_link_api-main/node_modules/jsonwebtoken"));

const API_BASE = process.env.SMOKE_API_URL || "http://localhost:5301/v1";
const API_ROOT = path.resolve(__dirname, "../../service_link_api-main");
const ADMIN_ROOT = path.resolve(__dirname, "../../service_link_admin-main");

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

function read(rel, root = API_ROOT) {
  return fs.readFileSync(path.join(root, rel), "utf8");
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
  const loaded =
    loadEnvFile(path.join(API_ROOT, ".env.local")) | loadEnvFile(path.join(API_ROOT, ".env"));
  if (!loaded) throw new Error("Missing service_link_api-main/.env.local or .env");
  const host = (process.env.DATABASE_HOST || "").toLowerCase();
  if (host && host !== "localhost" && host !== "127.0.0.1") {
    throw new Error(`Refusing non-local DATABASE_HOST=${process.env.DATABASE_HOST}`);
  }
  const apiHost = new URL(API_BASE).hostname.toLowerCase();
  if (apiHost !== "localhost" && apiHost !== "127.0.0.1") {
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
        sessionId: `smoke-integrity-${Date.now()}`,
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

function mintToken(user, secret) {
  return jwt.sign(
    {
      username: user.username || user.email,
      sub: +user.id,
      userId: +user.id,
      email: user.email || user.username,
      fullName: user.full_name || user.fullName || "Smoke",
      type: +user.type,
      roleIds: [],
      companyId: user.company_id ?? user.companyId ?? null,
    },
    secret,
    { expiresIn: "1h" },
  );
}

/** Same algorithm as API sydney-time / admin australianDatetime. */
function sydneyOffsetMinutes(at = new Date()) {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: "Australia/Sydney",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    dtf
      .formatToParts(at)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(
    +parts.year,
    +parts.month - 1,
    +parts.day,
    +parts.hour === 24 ? 0 : +parts.hour,
    +parts.minute,
    +parts.second,
  );
  return Math.round((asUtc - at.getTime()) / 60000);
}

function isForbidden(res) {
  return res.status === 403 || res.status === 401;
}

function staticChecks() {
  console.log("\n[static] source contract");

  const rolesGuard = read("src/auth/guards/roles.guard.ts");
  const rolesDec = read("src/auth/decorators/roles.decorator.ts");
  const sydney = read("src/helpers/sydney-time.ts");
  const companiesSvc = read("src/companies/companies.service.ts");
  const servicesSvc = read("src/services/services.service.ts");
  const sitesSvc = read("src/sites/sites.service.ts");
  const companiesCtl = read("src/companies/companies.controller.ts");
  const servicesCtl = read("src/services/services.controller.ts");
  const sitesCtl = read("src/sites/sites.controller.ts");
  const dailyCtl = read("src/user-daily-job/user-daily-jobs.controller.ts");
  const dailySvc = read("src/user-daily-job/user-daily-jobs.service.ts");
  const auHelper = read("src/library/helpers/australianDatetime.ts", ADMIN_ROOT);
  const actionType = read("src/constants/actionType.ts", ADMIN_ROOT);
  const companiesSaga = read("src/redux/companies/saga.ts", ADMIN_ROOT);
  const servicesSaga = read("src/redux/services/saga.ts", ADMIN_ROOT);
  const sitesSaga = read("src/redux/sites/saga.ts", ADMIN_ROOT);

  assert("RolesGuard present", /roles\.includes\(userType\)/.test(rolesGuard));
  assert("Roles decorator present", /ROLES_KEY/.test(rolesDec) && /SetMetadata/.test(rolesDec));
  assert(
    "API Sydney helper DST-aware",
    /Australia\/Sydney/.test(sydney) && /sydneyOffsetMinutes/.test(sydney) && /sydneyTodayRange/.test(sydney),
  );
  assert(
    "Admin australianDatetime uses Australia/Sydney",
    /AU_TIMEZONE\s*=\s*'Australia\/Sydney'/.test(auHelper) && /sydneyOffsetMinutes/.test(auHelper),
  );
  assert(
    "companies soft-delete only + purge()",
    /Use purge\(\) for permanent/.test(companiesSvc) &&
      /async purge\(id/.test(companiesSvc) &&
      !/if \(!company\.deletedAt\)[\s\S]*await this\.companyRepository\.delete/.test(companiesSvc),
  );
  assert(
    "services soft-delete only + purge()",
    /Use purge\(\) for permanent/.test(servicesSvc) && /async purge\(/.test(servicesSvc),
  );
  assert(
    "sites soft-delete only + purge()",
    /Use purge\(\) for permanent/.test(sitesSvc) && /async purge\(/.test(sitesSvc),
  );
  assert(
    "controllers expose DELETE :id/purge",
    /Delete\(':id\/purge'\)/.test(companiesCtl) &&
      /Delete\(':id\/purge'\)/.test(servicesCtl) &&
      /Delete\(':id\/purge'\)/.test(sitesCtl),
  );
  assert(
    "mutations use RolesGuard + ADMIN",
    /RolesGuard/.test(companiesCtl) &&
      /Roles\(userType\.ADMIN\)/.test(servicesCtl) &&
      /Roles\(userType\.ADMIN\)/.test(sitesCtl),
  );
  assert(
    "attendance Roles on controller",
    /Roles\(userType\.ADMIN,\s*userType\.STAFF\)/.test(dailyCtl) &&
      /Roles\(userType\.ADMIN\)/.test(dailyCtl) &&
      /getUsers/.test(dailyCtl),
  );
  assert(
    "attendance one-open + allowlist + sydneyTodayRange",
    /ATTENDANCE_ORDER_ALLOWLIST/.test(dailySvc) &&
      /sydneyTodayRange/.test(dailySvc) &&
      /Already checked in\. Check out before/.test(dailySvc) &&
      /\.transaction\(/.test(dailySvc),
  );
  assert(
    "customer site filter uses companyId not userId twice",
    /const companyId = \+userInfo\.companyId/.test(sitesSvc) &&
      !/params\.push\(userInfo\.userId,\s*userInfo\.userId\)/.test(sitesSvc),
  );
  assert("actionType.PURGE", /PURGE\s*=\s*"PURGE"/.test(actionType));
  assert(
    "admin sagas call /purge",
    /\/purge/.test(companiesSaga) && /\/purge/.test(servicesSaga) && /\/purge/.test(sitesSaga),
  );

  const dec = new Date("2026-12-09T12:00:00Z");
  const jul = new Date("2026-07-09T12:00:00Z");
  const decOff = sydneyOffsetMinutes(dec);
  const julOff = sydneyOffsetMinutes(jul);
  assert("Sydney Dec offset is +11 (DST)", decOff === 660, `got ${decOff}`);
  assert("Sydney Jul offset is +10", julOff === 600, `got ${julOff}`);
}

async function main() {
  console.log(`Integrity fixes smoke — ${API_BASE}`);
  loadLocalEnv();
  staticChecks();

  const db = new Client({
    host: process.env.DATABASE_HOST || "127.0.0.1",
    port: +(process.env.DATABASE_PORT || 5432),
    user: process.env.DATABASE_USERNAME || "postgres",
    password: process.env.DATABASE_PASSWORD || "postgres",
    database: process.env.DATABASE_DB_NAME || "service360",
  });
  await db.connect();

  console.log("\n[0] API + admin auth");
  const health = await requestJson("GET", `${API_BASE}/auth/checkUsername?username=smoke-probe`).catch(
    (e) => ({ status: 0, json: { error: e.message } }),
  );
  assert("API reachable", !!health.status, health.status ? `status=${health.status}` : health.json?.error);
  if (!health.status) {
    await db.end();
    console.log(`\n${"=".repeat(48)}`);
    console.log(`Result: ${passed} passed, ${failed} failed (static only — start local API on :5301 for live checks)`);
    if (failures.length) {
      console.log("Failures:");
      for (const f of failures) console.log(`  - ${f}`);
    }
    process.exit(failed ? 1 : 0);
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

  let adminAuth = await tryLogin(candidates);
  const secret = process.env.JWT_SECRET_KEY;
  if (!adminAuth && secret) {
    const admin = (
      await db.query(
        `SELECT id, username, email, full_name, type
         FROM users
         WHERE type = 3 AND status <> 4
         ORDER BY id
         LIMIT 1`,
      )
    ).rows[0];
    if (admin) {
      adminAuth = {
        token: mintToken(admin, secret),
        user: admin,
        loginAs: { username: admin.username || admin.email, minted: true },
      };
    }
  }
  assert("admin auth", !!adminAuth?.token, adminAuth?.loginAs?.username || "set SMOKE_ADMIN_USER / JWT_SECRET_KEY");
  if (!adminAuth?.token) {
    await db.end();
    throw new Error("Could not authenticate admin");
  }
  const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

  let staffToken = null;
  if (secret) {
    const staff = (
      await db.query(
        `SELECT id, username, email, full_name, type
         FROM users
         WHERE type = 2 AND status <> 4
         ORDER BY id
         LIMIT 1`,
      )
    ).rows[0];
    if (staff) {
      staffToken = mintToken(staff, secret);
      ok("staff token minted", staff.username || staff.email || `id=${staff.id}`);
    } else {
      fail("staff token minted", "no staff user in DB");
    }
  } else {
    fail("staff token minted", "JWT_SECRET_KEY missing");
  }
  const staffHeaders = staffToken ? { Authorization: `Bearer ${staffToken}` } : null;

  console.log("\n[1] Admin reads still work");
  const svcList = await requestJson("GET", `${API_BASE}/services?page=1&limit=1`, { headers: adminHeaders });
  assert(
    "admin GET /services",
    (svcList.status === 200 || svcList.status === 201) && svcList.json?.code === 1,
    `status=${svcList.status}`,
  );
  const coList = await requestJson("GET", `${API_BASE}/companies?page=1&limit=1`, { headers: adminHeaders });
  assert(
    "admin GET /companies",
    (coList.status === 200 || coList.status === 201) && coList.json?.code === 1,
    `status=${coList.status}`,
  );
  const siteSum = await requestJson("GET", `${API_BASE}/sites/summary`, { headers: adminHeaders });
  assert(
    "admin GET /sites/summary",
    (siteSum.status === 200 || siteSum.status === 201) && siteSum.json?.code === 1,
    `status=${siteSum.status}`,
  );
  const att = await requestJson("GET", `${API_BASE}/user-daily-jobs?page=1&limit=1`, {
    headers: adminHeaders,
  });
  assert(
    "admin GET /user-daily-jobs",
    (att.status === 200 || att.status === 201) && att.json?.code === 1,
    `status=${att.status}`,
  );

  console.log("\n[2] Staff role denials");
  if (staffHeaders) {
    const staffPostSvc = await requestJson("POST", `${API_BASE}/services`, {
      headers: staffHeaders,
      body: { name: "smoke-should-fail", frequencyType: 1 },
    });
    assert(
      "staff POST /services forbidden",
      isForbidden(staffPostSvc),
      `status=${staffPostSvc.status} code=${staffPostSvc.json?.code}`,
    );

    const staffPostCo = await requestJson("POST", `${API_BASE}/companies`, {
      headers: staffHeaders,
      body: { name: "smoke-should-fail-co" },
    });
    assert(
      "staff POST /companies forbidden",
      isForbidden(staffPostCo),
      `status=${staffPostCo.status}`,
    );

    const staffPurge = await requestJson("DELETE", `${API_BASE}/companies/1/purge`, {
      headers: staffHeaders,
    });
    assert(
      "staff DELETE /companies/:id/purge forbidden",
      isForbidden(staffPurge),
      `status=${staffPurge.status}`,
    );

    const staffUsers = await requestJson("GET", `${API_BASE}/user-daily-jobs/getUsers`, {
      headers: staffHeaders,
    });
    assert(
      "staff GET attendance getUsers forbidden",
      isForbidden(staffUsers),
      `status=${staffUsers.status}`,
    );

    const staffAtt = await requestJson("GET", `${API_BASE}/user-daily-jobs?page=1&limit=5`, {
      headers: staffHeaders,
    });
    assert(
      "staff GET /user-daily-jobs allowed",
      (staffAtt.status === 200 || staffAtt.status === 201) && staffAtt.json?.code === 1,
      `status=${staffAtt.status}`,
    );
  }

  console.log("\n[3] Attendance orderBy allowlist");
  const badOrder = await requestJson(
    "GET",
    `${API_BASE}/user-daily-jobs?page=1&limit=1&orderBy=${encodeURIComponent("items.id;DROP TABLE users")}`,
    { headers: adminHeaders },
  );
  assert(
    "bad orderBy does not 500",
    badOrder.status !== 500 && badOrder.json?.code === 1,
    `status=${badOrder.status} code=${badOrder.json?.code}`,
  );

  console.log("\n[4] Soft-delete second DELETE is not purge");
  const soft = (
    await db.query(
      `SELECT id FROM customer_companies WHERE deleted_at IS NOT NULL ORDER BY id LIMIT 1`,
    )
  ).rows[0];
  if (soft) {
    const second = await requestJson("DELETE", `${API_BASE}/companies/${soft.id}`, {
      headers: adminHeaders,
    });
    const after = (
      await db.query(`SELECT id, deleted_at IS NOT NULL AS soft FROM customer_companies WHERE id = $1`, [
        soft.id,
      ])
    ).rows[0];
    assert(
      "second DELETE leaves soft-deleted company in DB",
      !!after && after.soft === true,
      `stillSoft=${after?.soft} status=${second.status}`,
    );
    assert(
      "second DELETE is not success",
      second.json?.code !== 1,
      `code=${second.json?.code} msg=${second.json?.message || ""}`,
    );
  } else {
    ok("soft-delete second DELETE probe skipped", "no soft-deleted company in local DB");
  }

  // Confirm purge route is mounted for admin (business not-found OK; 403 means roles broken).
  const purgeProbe = await requestJson("DELETE", `${API_BASE}/companies/999999991/purge`, {
    headers: adminHeaders,
  });
  assert(
    "admin purge route not role-blocked",
    purgeProbe.status !== 403,
    `status=${purgeProbe.status} code=${purgeProbe.json?.code} msg=${purgeProbe.json?.message || ""}`,
  );

  await db.end();

  console.log(`\n${"=".repeat(48)}`);
  console.log(`Result: ${passed} passed, ${failed} failed`);
  if (failures.length) {
    console.log("Failures:");
    for (const f of failures) console.log(`  - ${f}`);
  }
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error("\nSmoke aborted:", err.message || err);
  process.exit(1);
});
