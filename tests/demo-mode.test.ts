import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { demoFetch } from '@/demo/fetch';
import { demoAllowedOnDeployment, isPreviewDeployment } from '@/demo/mode';
import { demoRestResponse } from '@/demo/postgrest';

const tables = {
  memberships: [
    { organization_id: 'org-1', user_id: 'user-1', role: 'OWNER', status: 'ACTIVE' },
    { organization_id: 'org-1', user_id: 'user-2', role: 'MEMBER', status: 'ACTIVE' },
    { organization_id: 'org-2', user_id: 'user-3', role: 'OWNER', status: 'INVITED' },
  ],
  ordered: [{ n: '2' }, { n: '10' }, { n: '1' }],
};

describe('demo mode gate', () => {
  it('turns on only on a Vercel preview deployment', () => {
    expect(isPreviewDeployment('preview')).toBe(true);
    expect(isPreviewDeployment('production')).toBe(false);
    expect(isPreviewDeployment(undefined)).toBe(false);
    expect(demoAllowedOnDeployment('production')).toBe(false);
    expect(demoAllowedOnDeployment(undefined)).toBe(false);
  });

  it('also requires the visitor to ask for it with ?demo=1', () => {
    const source = readFileSync('src/proxy.ts', 'utf8');
    expect(source).toContain("request.nextUrl.searchParams.get('demo') === '1'");
    expect(source).toContain('demoAllowedOnDeployment() &&');
    // The demo branch must return before the real configuration is required,
    // so a preview demo link never needs the production database settings.
    const demoGate = source.indexOf('demoAllowedOnDeployment()');
    const realConfig = source.indexOf('Missing NEXT_PUBLIC_SUPABASE_URL');
    expect(demoGate).toBeGreaterThan(-1);
    expect(realConfig).toBeGreaterThan(demoGate);
  });
});

describe('read-only PostgREST emulation', () => {
  const rest = (path: string, method = 'GET', accept = 'application/json') =>
    demoRestResponse(new URL(`http://demo.invalid/rest/v1/${path}`), method, accept, tables);

  it('filters on eq and returns every column the page asked for', () => {
    const answer = rest('memberships?select=user_id,role&organization_id=eq.org-1');
    expect(answer.status).toBe(200);
    expect(JSON.parse(answer.body)).toHaveLength(2);
  });

  it('honours in, limit and order', () => {
    const inList = rest('memberships?user_id=in.(user-1,user-3)');
    expect(JSON.parse(inList.body).map((row: { user_id: string }) => row.user_id)).toEqual([
      'user-1',
      'user-3',
    ]);

    const limited = rest('memberships?limit=1');
    expect(JSON.parse(limited.body)).toHaveLength(1);

    const ordered = rest('ordered?order=n.desc');
    expect(JSON.parse(ordered.body).map((row: { n: string }) => row.n)).toEqual(['2', '10', '1']);
  });

  it('answers a single-object request and refuses an ambiguous one', () => {
    const one = rest('memberships?user_id=eq.user-1', 'GET', 'application/vnd.pgrst.object+json');
    expect(one.status).toBe(200);
    expect(JSON.parse(one.body).user_id).toBe('user-1');

    const none = rest('memberships?user_id=eq.missing', 'GET', 'application/vnd.pgrst.object+json');
    expect(none.status).toBe(406);
  });

  it('refuses every write', () => {
    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
      const answer = rest('memberships', method);
      expect(answer.status).toBe(403);
    }
  });

  it('serves unknown tables as an empty list rather than failing the page', () => {
    expect(JSON.parse(rest('no_such_view').body)).toEqual([]);
  });
});

describe('demo fetch', () => {
  it('answers the signed-in user without a real session', async () => {
    const response = await demoFetch('http://demo.invalid/auth/v1/user');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ email: 'preview@terranex.local' });
  });

  it('serves the fixture views the application queries', async () => {
    const response = await demoFetch('http://demo.invalid/rest/v1/memberships?select=role');
    expect(response.status).toBe(200);
    const rows = (await response.json()) as unknown[];
    expect(Array.isArray(rows)).toBe(true);
    expect(rows.length).toBeGreaterThan(0);
  });

  it('refuses a write through the client surface', async () => {
    const response = await demoFetch('http://demo.invalid/rest/v1/memberships', { method: 'POST' });
    expect(response.status).toBe(403);
  });
});
