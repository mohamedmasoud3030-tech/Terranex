/**
 * Read-only PostgREST emulation for the hosted demo.
 *
 * The preview deployment can be opened with `?demo=1` (only when
 * VERCEL_ENV=preview) and then answers the application's queries from the same
 * synthetic fixtures the offline UI harness uses, instead of a real database.
 * Writes are refused: the demo link can never change anything.
 */

export type DemoTable = Record<string, unknown[]>;
export type DemoResponse = { status: number; body: string; headers: Record<string, string> };

const JSON_HEADERS = { 'content-type': 'application/json' };

type Filter = { op: string; raw: string };

function parseFilter(value: string): Filter {
  const dot = value.indexOf('.');
  if (dot < 0) return { op: 'eq', raw: value };
  return { op: value.slice(0, dot), raw: value.slice(dot + 1) };
}

function compare(cell: unknown, filter: Filter): boolean {
  const { op, raw } = filter;
  switch (op) {
    case 'eq':
      return String(cell) === raw;
    case 'neq':
      return String(cell) !== raw;
    case 'is':
      return raw === 'null' ? cell === null || cell === undefined : String(cell) === raw;
    case 'in': {
      const list = raw.replace(/^\(|\)$/g, '').split(',').map((entry) => entry.replace(/^"|"$/g, ''));
      return list.includes(String(cell));
    }
    case 'gte':
      return String(cell) >= raw;
    case 'lte':
      return String(cell) <= raw;
    case 'gt':
      return String(cell) > raw;
    case 'lt':
      return String(cell) < raw;
    case 'like':
      return likeMatches(cell, raw, false);
    case 'ilike':
      return likeMatches(cell, raw, true);
    default:
      return true;
  }
}

/**
 * SQL LIKE, as far as the application uses it: `%` is any run of characters,
 * `_` is one, everything else is literal. A null cell never matches, which is
 * what a search expects of a missing value.
 */
function likeMatches(cell: unknown, pattern: string, insensitive: boolean): boolean {
  if (cell === null || cell === undefined) return false;
  const body = pattern
    .split('')
    .map((char) => {
      if (char === '%') return '.*';
      if (char === '_') return '.';
      return char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  const flags = insensitive ? 'i' : '';
  return new RegExp(`^${body}$`, flags).test(String(cell));
}

/**
 * A PostgREST `or=(a.ilike.%x%,b.ilike.%y%)` group: any one clause matching is
 * enough. The search box sends one so a name and a mobile number share a field.
 */
function orMatches(row: Record<string, unknown>, raw: string): boolean {
  const body = raw.replace(/^\(|\)$/g, '');
  if (!body) return true;
  return body.split(',').some((clause) => {
    const dot = clause.indexOf('.');
    if (dot < 0) return false;
    const column = clause.slice(0, dot);
    const filter = parseFilter(clause.slice(dot + 1));
    return compare(row[column], filter);
  });
}

/**
 * Answer one `/rest/v1/<table>` request from the fixtures.
 * Only GET and HEAD are served; anything that would write is refused.
 */
export function demoRestResponse(
  url: URL,
  method: string,
  accept: string,
  tables: DemoTable,
): DemoResponse {
  const table = url.pathname.replace('/rest/v1/', '');
  if (table.startsWith('rpc/')) {
    // A fixture may answer a database function by name (`rpc/list_landing_bookings`).
    // supabase-js calls a function with POST, so a read-only demo has to accept it
    // here; the answer is a fixture row list and never reaches a database.
    // With no fixture the function returns null, which the caller reads as an empty list.
    const rpcRows = tables[table];
    return { status: 200, body: JSON.stringify(Array.isArray(rpcRows) ? rpcRows : null), headers: JSON_HEADERS };
  }

  if (method !== 'GET' && method !== 'HEAD') {
    return {
      status: 403,
      body: JSON.stringify({ message: 'وضع المعاينة للقراءة فقط.' }),
      headers: JSON_HEADERS,
    };
  }

  const source = tables[table];
  let rows = Array.isArray(source) ? [...source] : [];

  let order: string | null = null;
  let limit: number | null = null;
  for (const [key, value] of url.searchParams.entries()) {
    if (key === 'select' || key === 'offset') continue;
    if (key === 'order') {
      order = value;
      continue;
    }
    if (key === 'limit') {
      limit = Number(value);
      continue;
    }
    if (key === 'or') {
      rows = rows.filter((row) => orMatches(row as Record<string, unknown>, value));
      continue;
    }
    const filter = parseFilter(value);
    rows = rows.filter((row) => compare((row as Record<string, unknown>)[key], filter));
  }

  if (order) {
    const [column, direction] = order.split('.');
    rows.sort((left, right) => {
      const a = (left as Record<string, unknown>)[column];
      const b = (right as Record<string, unknown>)[column];
      const result = String(a) > String(b) ? 1 : String(a) < String(b) ? -1 : 0;
      return direction === 'desc' ? -result : result;
    });
  }
  if (limit !== null && Number.isFinite(limit)) rows = rows.slice(0, limit);

  // PostgREST's content range: `first-last/total`, and `*/0` when nothing
  // matched. A count-only query (`.select(..., { count: 'exact', head: true })`)
  // reads the total from this header, so it has to be exact.
  const headers = {
    ...JSON_HEADERS,
    'content-range': rows.length === 0 ? '*/0' : `0-${rows.length - 1}/${rows.length}`,
  };

  if (accept.includes('vnd.pgrst.object')) {
    if (rows.length !== 1) {
      return {
        status: 406,
        body: JSON.stringify({
          code: 'PGRST116',
          message: 'JSON object requested, multiple (or no) rows returned',
          details: `Results contain ${rows.length} rows`,
        }),
        headers,
      };
    }
    return { status: 200, body: JSON.stringify(rows[0]), headers };
  }

  return { status: 200, body: JSON.stringify(rows), headers };
}
