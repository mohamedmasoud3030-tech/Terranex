import type { Metadata, Viewport } from 'next';
import { redirect } from 'next/navigation';
import { PwaInstall } from '@/features/pilot/pwa';
import { createClient } from '@/shared/supabase/server';
import { signOut } from '@/features/auth/actions';

export const metadata: Metadata = {
  applicationName: 'تيرانكس',
  appleWebApp: { capable: true, title: 'تيرانكس', statusBarStyle: 'default' },
  icons: { apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = { themeColor: '#0e5c46' };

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
        <PwaInstall />
      </main>
    </div>
  );
}
