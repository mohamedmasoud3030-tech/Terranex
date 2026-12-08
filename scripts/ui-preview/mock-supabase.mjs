#!/usr/bin/env node
/**
 * Local, offline mock of the tiny Supabase surface the Terranex UI reads
 * (GoTrue `/auth/v1/user` + PostgREST `GET /rest/v1/<view>`).
 *
 * Purpose: render every route of the real Next.js application in a sandbox
 * with NO network access to production Supabase, so the rendered interface
 * can be inspected at mobile/tablet/desktop widths. It is a review tool only:
 * writes are rejected, nothing is persisted, and the fixture data is
 * explicitly synthetic (`DEMO-UI-PREVIEW`). It must never be used as
 * customer evidence.
 *
 * Usage:
 *   node scripts/ui-preview/mock-supabase.mjs            # port 54329
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54329 npm run dev
 *   Cookie for a signed-in session: run with `--print-cookie`.
 */
import http from 'node:http';
import { fixtures, DEMO_USER } from './fixtures.mjs';

import { randomBytes, randomUUID } from 'node:crypto';

const PORT = Number(process.env.MOCK_SUPABASE_PORT ?? 54329);
const SCENARIO = process.env.MOCK_SCENARIO ?? 'populated'; // populated | empty
// Opt-in write emulation, used only by the first-run flow check
// (`node scripts/ui-preview/first-run-flow.mjs`). Off by default: the harness
// is a read-only review tool unless a caller explicitly asks for this.
const DEMO_WRITES = process.env.MOCK_DEMO_WRITES === '1';
const written = new Map();
// Synthetic session material for the local mock only. Values come from the
// environment (so nothing secret-looking is committed) and default to random
// per-process strings; `--print-cookie` and the login form use the same env.
const ACCESS_TOKEN = process.env.MOCK_ACCESS_TOKEN ?? randomBytes(16).toString('hex');
const REFRESH_TOKEN = process.env.MOCK_REFRESH_TOKEN ?? randomBytes(16).toString('hex');
const LOGIN_EMAIL = process.env.MOCK_LOGIN_EMAIL ?? 'preview@terranex.local';
const LOGIN_SECRET = process.env.MOCK_LOGIN_SECRET ?? randomBytes(8).toString('hex');

function sessionCookieValue() {
  const session = {
    access_token: ACCESS_TOKEN,
    token_type: 'bearer',
    expires_in: 3600 * 24,
    expires_at: Math.floor(Date.now() / 1000) + 3600 * 24,
    refresh_token: REFRESH_TOKEN,
    user: DEMO_USER,
  };
  const b64 = Buffer.from(JSON.stringify(session), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `base64-${b64}`;
}

if (process.argv.includes('--print-cookie')) {
  console.log(`sb-127-auth-token=${sessionCookieValue()}`);
  process.exit(0);
}

function parseFilter(value) {
  // "eq.abc" | "in.(a,b)" | "is.null" | "neq.x"
  const dot = value.indexOf('.');
  const op = value.slice(0, dot);
  const raw = value.slice(dot + 1);
  return { op, raw };
}

/** PostgREST `or=(a.ilike.%x%,b.eq.y)`: any clause matching keeps the row. */
function parseOr(value) {
  return value.replace(/^\(|\)$/g, '').split(',').filter(Boolean).map((part) => {
    const first = part.indexOf('.');
    const second = part.indexOf('.', first + 1);
    return { col: part.slice(0, first), op: part.slice(first + 1, second), raw: part.slice(second + 1) };
  });
}

function matches(row, key, { op, raw }) {
  const v = row[key];
  switch (op) {
    case 'eq': return String(v) === raw;
    case 'neq': return String(v) !== raw;
    case 'is': return raw === 'null' ? v === null || v === undefined : String(v) === raw;
    case 'in': {
      const list = raw.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, ''));
      return list.includes(String(v));
    }
    case 'ilike': {
      const needle = raw.replace(/%/g, '').toLowerCase();
      return String(v ?? '').toLowerCase().includes(needle);
    }
    case 'gte': return v >= raw;
    case 'lte': return v <= raw;
    case 'gt': return v > raw;
    case 'lt': return v < raw;
    default: return true;
  }
}

function demoBaseRows(table) {
  const source = fixtures[SCENARIO]?.[table] ?? fixtures.populated[table];
  let rows = Array.isArray(source) ? [...source] : [];
  if (SCENARIO === 'empty' && !fixtures.empty[table]) rows = [];
  // The flow check starts from a farm with nothing in it.
  if (DEMO_WRITES && (table === 'investment_projects' || table.startsWith('livestock_'))) rows = [];
  return rows.concat(written.get(table) ?? []);
}

function pushRow(table, row) {
  const rows = written.get(table) ?? [];
  rows.push(row);
  written.set(table, rows);
}

function handleRpc(req, res, name) {
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    let args = {};
    try { args = JSON.parse(body || '{}'); } catch { args = {}; }
    const id = randomUUID();
    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    const reply = (value) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    switch (name) {
      case 'create_investment_project':
        pushRow('investment_projects', {
          id, organization_id: args.p_organization_id, name: args.p_name,
          internal_reference: args.p_internal_reference ?? null, description: null,
          lifecycle_state: 'DRAFT', reporting_currency: 'EGP', sector: args.p_sector ?? 'LIVESTOCK', created_at: now,
        });
        return reply(id);
      case 'create_livestock_site':
        pushRow('livestock_sites_read', {
          id, organization_id: args.p_organization_id, project_id: args.p_project_id,
          name: args.p_name, internal_reference: args.p_internal_reference, site_type: args.p_site_type,
        });
        return reply(id);
      case 'create_livestock_herd':
        pushRow('livestock_herds_read', {
          id, organization_id: args.p_organization_id, project_id: args.p_project_id,
          name: args.p_name, internal_reference: args.p_internal_reference, species: args.p_species, purpose: args.p_purpose,
        });
        return reply(id);
      case 'create_livestock_cohort':
        pushRow('livestock_cohorts_read', {
          id, organization_id: args.p_organization_id, project_id: args.p_project_id,
          herd_id: args.p_herd_id, herd_name: 'قطيع أغنام العرض', herd_reference: 'DEMO-HERD',
          species: 'SHEEP', purpose: 'MEAT', initial_site_id: args.p_initial_site_id, initial_site_name: 'العنبر الرئيسي',
          cohort_reference: args.p_cohort_reference, origin_type: args.p_origin_type, origin_date: args.p_origin_date,
          opening_headcount: Number(args.p_opening_headcount ?? 0), sex_composition: null, breed_descriptor: null,
          opening_weight_value: null, opening_weight_unit: null, opening_weight_basis: null,
          origin_evidence_reference: null, notes: null, created_by: DEMO_USER.id, created_at: now,
          lifecycle_state: 'PLANNED', operational_inception_at: null, is_operational_as_of_now: false,
        });
        return reply(id);
      case 'transition_livestock_cohort': {
        const opened = (written.get('livestock_cohorts_read') ?? []).find((row) => row.id === args.p_cohort_id);
        if (opened) {
          pushRow('livestock_cohort_quantity_rollforward', {
            cohort_id: opened.id, organization_id: opened.organization_id, project_id: opened.project_id,
            cohort_reference: opened.cohort_reference, opening_headcount: opened.opening_headcount,
            births: 0, mortality: 0, split_in: 0, split_out: 0, merge_in: 0, merge_out: 0,
            quantity_increase: 0, quantity_decrease: 0, current_quantity: opened.opening_headcount,
          });
        }
        const cohort = (written.get('livestock_cohorts_read') ?? []).find((row) => row.id === args.p_cohort_id);
        if (cohort) {
          cohort.lifecycle_state = args.p_new_state ?? 'ACTIVE';
          // Activation is what makes a batch operational in the read models.
          if (cohort.lifecycle_state === 'ACTIVE') {
            cohort.operational_inception_at = now;
            cohort.is_operational_as_of_now = true;
          }
        }
        return reply(null);
      }
      case 'register_livestock_animal':
        pushRow('livestock_animal_register_read', {
          animal_id: id, organization_id: args.p_organization_id, project_id: args.p_project_id,
          cohort_id: args.p_cohort_id, cohort_reference: 'DEMO-BATCH-01', species: 'SHEEP',
          owner_number: args.p_owner_number,
          identifier_normalized: String(args.p_owner_number ?? '').trim().replace(/[\s-]+/g, '').toUpperCase(),
          sex: args.p_sex ?? 'UNKNOWN', entry_date: args.p_entry_date, entry_weight_kg: args.p_entry_weight_kg ?? null,
          color: args.p_color ?? null,
          status: 'ACTIVE', exit_on: null, slaughter_event_id: null,
        });
        return reply(id);
      case 'create_livestock_slaughter_booking':
        pushRow('livestock_slaughter_bookings_read', {
          id, organization_id: args.p_organization_id, project_id: args.p_project_id,
          customer_name: args.p_customer_name, portion: args.p_portion, booked_on: args.p_booked_on,
          pricing_basis: args.p_pricing_basis, price_minor_units: String(args.p_price_minor_units ?? '0'),
          deposit_minor_units: String(args.p_deposit_minor_units ?? '0'), currency: args.p_currency ?? 'EGP',
          status: 'OPEN', slaughter_event_id: null, allocated_weight_kg: null, allocated_at: null,
          delivered_on: null, delivered_weight_kg: null, total_minor_units: null, remaining_minor_units: null,
          canceled_on: null, cancel_reason: null, notes: null, created_at: now,
        });
        return reply(id);
      case 'cancel_livestock_slaughter_booking': {
        const booking = (written.get('livestock_slaughter_bookings_read') ?? []).find((row) => row.id === args.p_booking_id);
        if (booking) {
          booking.status = 'CANCELED';
          booking.canceled_on = today;
          booking.cancel_reason = args.p_reason ?? null;
        }
        return reply(args.p_booking_id ?? null);
      }
      default:
        // Setup commands whose only effect the screens do not read.
        return reply(id);
    }
  });
}

function handleRest(req, res, url) {
  const table = url.pathname.replace('/rest/v1/', '');
  // Read-only functions are called with POST by the Supabase client. The demo
  // showcase actions write through a function too, so a POST with writes on is
  // handled by handleRpc; everything else answers from fixtures.
  if (table.startsWith('rpc/')) {
    if (DEMO_WRITES && req.method === 'POST') return handleRpc(req, res, table.slice(4));
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: 'UI preview mock is read-only' }));
      return;
    }
    const source = fixtures[SCENARIO]?.[table] ?? fixtures.populated[table];
    let rows = Array.isArray(source) ? [...source] : [];
    if (SCENARIO === 'empty' && !fixtures.empty[table]) rows = [];
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(rows));
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ message: 'UI preview mock is read-only' }));
    return;
  }
  let rows = demoBaseRows(table);

  let order = null;
  let limit = null;
  for (const [key, value] of url.searchParams.entries()) {
    if (key === 'select') continue;
    if (key === 'order') { order = value; continue; }
    if (key === 'limit') { limit = Number(value); continue; }
    if (key === 'offset') continue;
    if (key === 'or') {
      const clauses = parseOr(value);
      rows = rows.filter((row) => clauses.some((clause) =>
        matches(row, clause.col, { op: clause.op, raw: clause.raw })));
      continue;
    }
    const f = parseFilter(value);
    rows = rows.filter((row) => matches(row, key, f));
  }
  if (order) {
    const [col, dir] = order.split('.');
    rows.sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (dir === 'desc' ? -1 : 1));
  }
  if (limit !== null) rows = rows.slice(0, limit);

  const accept = req.headers.accept ?? '';
  const wantsObject = accept.includes('vnd.pgrst.object');
  const headers = { 'content-type': 'application/json', 'content-range': `0-${rows.length}/${rows.length}` };
  if (wantsObject) {
    if (rows.length === 0) {
      res.writeHead(406, headers);
      res.end(JSON.stringify({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: 'Results contain 0 rows' }));
      return;
    }
    res.writeHead(200, headers);
    res.end(JSON.stringify(rows[0]));
    return;
  }
  res.writeHead(200, headers);
  res.end(JSON.stringify(rows));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (url.pathname === '/auth/v1/user') {
    const auth = req.headers.authorization ?? '';
    if (!auth.includes(ACCESS_TOKEN)) {
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ code: 401, msg: 'invalid JWT' }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(DEMO_USER));
    return;
  }
  if (url.pathname === '/auth/v1/token') {
    // Password sign-in: accept a single synthetic credential pair.
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let ok = false;
      try { const j = JSON.parse(body); ok = j.email === LOGIN_EMAIL && j.password === LOGIN_SECRET; } catch { /* noop */ }
      if (!ok) {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials' }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        access_token: ACCESS_TOKEN, token_type: 'bearer', expires_in: 86400,
        expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: REFRESH_TOKEN, user: DEMO_USER,
      }));
    });
    return;
  }
  if (url.pathname === '/auth/v1/logout') { res.writeHead(204); res.end(); return; }
  if (url.pathname.startsWith('/rest/v1/')) return handleRest(req, res, url);
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ message: `mock: unhandled ${req.method} ${url.pathname}` }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`mock-supabase listening on http://127.0.0.1:${PORT} scenario=${SCENARIO}`);
  console.log(`login: ${LOGIN_EMAIL} / MOCK_LOGIN_SECRET=${LOGIN_SECRET} (set MOCK_ACCESS_TOKEN to reuse --print-cookie across processes)`);
});
