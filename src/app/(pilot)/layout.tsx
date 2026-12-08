import { redirect } from 'next/navigation';
import { createClient } from '@/shared/supabase/server';
import { signOut } from '@/features/auth/actions';

/**
 * Simplified pilot shell: one column, no side navigation, no tabs, no menus.
 * Every screen reachable from here sits exactly one level below the home screen.
 */
export default async function PilotLayout({ children }: { children: React.ReactNode }) {
  const client = await createClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) redirect('/login');
  return (
    <div className="pilot-frame">
      <a className="skip-link" href="#content">
        تخطي إلى المحتوى
      </a>
      <header className="pilot-bar">
        <span className="pilot-brand">تيرانكس</span>
        <form action={signOut}>
          <button type="submit" className="button secondary sm">
            تسجيل الخروج
          </button>
        </form>
      </header>
      <main id="content" className="pilot-main">
        {children}
      </main>
    </div>
  );
}
