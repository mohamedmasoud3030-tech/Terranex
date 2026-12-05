import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/shared/supabase/server';
import { signOut } from '@/features/auth/actions';
import { getActiveOrganization } from '@/features/organizations/context';
import { getCurrentMembership } from '@/features/finance/queries';
import { OrganizationSwitcher } from '@/features/organizations/switcher';
import { AppNav } from '@/shared/ui/app-nav';
import { BrandMark } from '@/shared/ui/sector';
import { SideNav } from '@/shared/ui/side-nav';
import { ThemeToggle } from '@/shared/ui/theme-toggle';
import { PermissionState } from '@/shared/ui';
import { isFieldRole } from '@/features/roles';
import { isMoneyPath, projectShellId } from '@/features/workspace/money-routes';

/**
 * AppShell: authentication gate + one-row top bar + `main#content` landmark.
 * Page actions never live here; only global navigation and session tools.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) redirect('/login');
  const { organization, organizations } = await getActiveOrganization();
  // The role shapes navigation: a farm worker or vet is not shown the money
  // surfaces, and the database refuses them anyway.
  const membership = organization ? await getCurrentMembership(organization.id) : null;
  const role = membership?.role ?? null;
  // A farm role never sees a money surface. A project shell sends it to the
  // farm; any other money route answers with one clear message instead of an
  // empty screen of zeros.
  const pathname = (await headers()).get('x-terranex-pathname') ?? '';
  const projectId = isFieldRole(role) ? projectShellId(pathname) : null;
  if (projectId) redirect(`/projects/${projectId}/livestock`);
  const moneyBlocked = isFieldRole(role) && isMoneyPath(pathname);
  const tools = (
    <>
      <OrganizationSwitcher organizations={organizations} activeId={organization?.id ?? null} />
      <form action={signOut}>
        <button type="submit" className="button secondary sm">تسجيل الخروج</button>
      </form>
    </>
  );
  return (
    <div className="app-frame">
      <a className="skip-link" href="#content">تخطي إلى المحتوى</a>
      <aside className="app-sidebar">
        <Link href="/" className="brand" aria-label="تيرانكس — الصفحة الرئيسية">
          <BrandMark />
          <span className="brand-text">
            <small>بيئة تطوير</small>
            تيرانكس
          </span>
        </Link>
        <SideNav role={role} />
        <div id="sidebar-project-slot" />
        <div className="sidebar-foot">
          <ThemeToggle />
          {tools}
        </div>
      </aside>
      <div className="shell app-content">
        <header className="app-topbar app-topbar-mobile">
          <Link href="/" className="brand" aria-label="تيرانكس — الصفحة الرئيسية">
            <BrandMark />
            تيرانكس
          </Link>
          <AppNav role={role} tools={<>{tools}<ThemeToggle /></>} />
        </header>
        <main id="content">
          {moneyBlocked ? (
            <PermissionState
              message="مش مسموح لك تشوف الجزء ده. الجزء ده فيه فلوس وأرباح، ودورك في المزرعة يغطي الوزن والعلف والتحصين بس. لو محتاجه، اطلبه من مالك المنظمة."
              backHref="/livestock"
              backLabel="العودة للوحة المزرعة"
            />
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
