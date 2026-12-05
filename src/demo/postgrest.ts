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
    default:
      return true;
  }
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
  if (method !== 'GET' && method !== 'HEAD') {
    return {
      status: 403,
      body: JSON.stringify({ message: 'وضع المعاينة للقراءة فقط.' }),
      headers: JSON_HEADERS,
    };
  }

  const table = url.pathname.replace('/rest/v1/', '');
  if (table.startsWith('rpc/')) {
    return { status: 200, body: 'null', headers: JSON_HEADERS };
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

  const headers = { ...JSON_HEADERS, 'content-range': `0-${rows.length}/${rows.length}` };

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
