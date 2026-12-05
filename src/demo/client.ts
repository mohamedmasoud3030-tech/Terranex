/**
 * The Supabase client used in demo mode: same query surface as the real one,
 * answered from the synthetic fixtures, with a signed-in demo user and no way
 * to write anything.
 */
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import { demoUser } from './data';
import { demoFetch } from './fetch';

export async function createDemoClient() {
  const jar = await cookies();
  const client = createServerClient('http://demo.invalid', 'demo-preview-key', {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: () => {
        /* Demo sessions are not persisted. */
      },
    },
    global: { fetch: demoFetch as unknown as typeof fetch },
  });

  const auth = {
    getUser: async () => ({ data: { user: demoUser }, error: null }),
    getSession: async () => ({
      data: { session: { access_token: 'demo', user: demoUser } },
      error: null,
    }),
    signOut: async () => ({ error: null }),
    signInWithPassword: async () => ({
      data: { user: null, session: null },
      error: { message: 'وضع المعاينة للقراءة فقط.' },
    }),
    resetPasswordForEmail: async () => ({ error: null }),
    exchangeCodeForSession: async () => ({ data: { session: null }, error: null }),
  };

  return new Proxy(client, {
    get(target, property, receiver) {
      if (property === 'auth') return auth;
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as typeof client;
}
