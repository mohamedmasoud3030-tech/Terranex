import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';

import { DEMO_HEADER } from '@/demo/mode';
import { supabaseEnv } from './env';

/** True when this request arrived through a preview demo link (`?demo=1`). */
export async function demoRequest(): Promise<boolean> {
  if (process.env.VERCEL_ENV !== 'preview') return false;
  const incoming = await headers();
  return incoming.get(DEMO_HEADER) === '1';
}

export async function createClient() {
  if (await demoRequest()) {
    const { createDemoClient } = await import('@/demo/client');
    return createDemoClient();
  }

  const jar = await cookies();
  const { url, key } = supabaseEnv();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(items) {
        try {
          items.forEach(({ name, value, options }) => jar.set(name, value, options));
        } catch {
          /* Server Components cannot write cookies. */
        }
      },
    },
  });
}
