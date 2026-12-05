import { cookies } from 'next/headers';
import { DEMO_HIDDEN_COOKIE } from './demo-showcase';

/**
 * Which demo farm the owner has cleared off the screens, if any.
 *
 * A cleared showcase is hidden, not deleted: the farm records stay in the
 * database, and only the application stops listing them. Server-side only,
 * because it reads the request's cookies.
 */
export async function getHiddenDemoProjectId(): Promise<string | null> {
  const jar = await cookies();
  const value = jar.get(DEMO_HIDDEN_COOKIE)?.value;
  return value && /^[0-9a-f-]{36}$/i.test(value) ? value : null;
}
