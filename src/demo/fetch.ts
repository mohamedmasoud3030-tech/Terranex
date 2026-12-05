/**
 * A `fetch` that answers the Supabase surface from the synthetic fixtures.
 *
 * Wired into the Supabase client only in demo mode, so the application code
 * runs unchanged: it still builds the same PostgREST queries, they are just
 * served in-process from demo data instead of a database.
 */
import { demoUser, demoTables } from './data';
import { demoRestResponse } from './postgrest';

const READ_ONLY_MESSAGE = 'وضع المعاينة للقراءة فقط.';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export async function demoFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {

  const request = input instanceof Request ? input : null;
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(raw, 'http://demo.invalid');
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const accept = new Headers(init?.headers ?? request?.headers).get('accept') ?? '';

  if (url.pathname.startsWith('/rest/v1/')) {
    const answer = demoRestResponse(url, method, accept, demoTables());
    return new Response(method === 'HEAD' ? null : answer.body, {
      status: answer.status,
      headers: answer.headers,
    });
  }

  // GoTrue: the demo visitor is always the synthetic preview user.
  if (url.pathname === '/auth/v1/user') return json(demoUser);
  if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
  if (url.pathname.startsWith('/auth/v1/')) return json({ message: READ_ONLY_MESSAGE }, 403);

  return json({ message: 'demo mode: no such endpoint' }, 404);
}
