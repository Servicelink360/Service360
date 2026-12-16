/**
 * Phase 1 security smoke — LOCALHOST only.
 * Checks SEC-C1/C2/C3/H1/H5 basics against http://localhost:5301
 */
const http = require('http');
const https = require('https');
const { URL } = require('url');
const fs = require('fs');
const path = require('path');

const API_BASE = process.env.SMOKE_API_URL || 'http://localhost:5301/v1';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    let v = line.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    const key = line.slice(0, i).trim();
    if (!process.env[key]) process.env[key] = v;
  }
}

loadEnvFile(path.resolve(__dirname, '../../service_link_api-main/.env.local'));
loadEnvFile(path.resolve(__dirname, '../../service_link_api-main/.env'));

const host = (process.env.DATABASE_HOST || '').toLowerCase();
if (host && host !== 'localhost' && host !== '127.0.0.1') {
  console.error('Refusing non-local DB host');
  process.exit(1);
}
if (!['localhost', '127.0.0.1'].includes(new URL(API_BASE).hostname)) {
  console.error('Refusing non-local API');
  process.exit(1);
}

let passed = 0;
let failed = 0;

function ok(name, detail) {
  passed += 1;
  console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`);
}
function fail(name, detail) {
  failed += 1;
  console.error(`  FAIL  ${name} — ${detail}`);
}
function assert(name, cond, detail) {
  if (cond) ok(name, detail);
  else fail(name, detail || 'assertion failed');
}

function requestJson(method, urlStr, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const lib = u.protocol === 'https:' ? https : http;
    const data = body != null ? JSON.stringify(body) : null;
    const req = lib.request(
      {
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        headers: {
          Accept: 'application/json',
          ...(data
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(data),
              }
            : {}),
          ...headers,
        },
        timeout: 20000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch {
            json = { raw: raw.slice(0, 400) };
          }
          resolve({ status: res.statusCode, json, raw });
        });
      },
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function isUnauthorized(res) {
  return (
    res.status === 401 ||
    res.status === 403 ||
    res.json?.statusCode === 401 ||
    res.json?.statusCode === 403 ||
    /unauthorized|forbidden/i.test(String(res.json?.message || ''))
  );
}

(async () => {
  console.log('Phase 1 security smoke —', API_BASE);

  const tryPw = await requestJson('GET', `${API_BASE}/users/tryPassword`);
  assert(
    'TEST-SEC-C1 tryPassword gone/denied',
    tryPw.status === 404 || isUnauthorized(tryPw) || tryPw.json?.code !== 1,
    `status=${tryPw.status} code=${tryPw.json?.code}`,
  );

  for (const [name, method, path] of [
    ['C2 uploadFile', 'POST', '/uploadFile'],
    ['C2 uploadFiles', 'POST', '/uploadFiles'],
    ['C2 import-excel', 'POST', '/import-excel'],
    ['C3 uploadImage', 'POST', '/common/uploadImage'],
    ['C3 generatePresignedUrl', 'POST', '/common/generatePresignedUrl'],
  ]) {
    const res = await requestJson(method, `${API_BASE}${path}`, {
      body: method === 'POST' ? {} : undefined,
    });
    assert(`TEST-SEC-${name}`, isUnauthorized(res), `status=${res.status}`);
  }

  const adminUpdate = await requestJson('POST', `${API_BASE}/admin/update-credentials`, {
    body: { username: 'x', password: 'y' },
  });
  assert(
    'admin update-credentials requires auth',
    isUnauthorized(adminUpdate),
    `status=${adminUpdate.status}`,
  );

  const usersList = await requestJson('GET', `${API_BASE}/users?type=2&limit=1&page=1`);
  assert('TEST-SEC-H5 users list unauth', isUnauthorized(usersList), `status=${usersList.status}`);

  const signIn = await requestJson('POST', `${API_BASE}/auth/signIn`, {
    body: {
      username: process.env.SMOKE_ADMIN_USER || process.env.ADMIN_EMAIL || 'helpdesk@servicelink.net.au',
      password: process.env.SMOKE_PASS || process.env.ADMIN_PASSWORD || '',
    },
  });
  // LocalAuth may need form fields - try common shape
  let token =
    signIn.json?.data?.access_token ||
    signIn.json?.data?.accessToken ||
    signIn.json?.access_token;
  if (!token && process.env.SMOKE_PASS) {
    // retry with email field
    const s2 = await requestJson('POST', `${API_BASE}/auth/signIn`, {
      body: {
        email: process.env.SMOKE_ADMIN_USER || 'helpdesk@servicelink.net.au',
        password: process.env.SMOKE_PASS,
        username: process.env.SMOKE_ADMIN_USER || 'helpdesk@servicelink.net.au',
      },
    });
    token = s2.json?.data?.access_token || s2.json?.data?.accessToken;
  }

  const deploy = await requestJson('GET', `${API_BASE.replace(/\/v1$/, '')}/deploy-status`);
  assert(
    'deploy-status still public',
    deploy.status === 200 || deploy.status === 201,
    `status=${deploy.status}`,
  );

  console.log(`\nPhase 1 security smoke: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
