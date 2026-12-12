import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { FarmPwa } from './_pwa';
import { FarmTabs } from './_tabs';
import shell from '@/features/farm/farm-shell.module.css';

export const dynamic = 'force-dynamic';

/** The farm app's shell: dark green header, the screen, and the four tabs under it. */
export default function FarmLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="stack-lg" style={{ padding: '0.75rem', paddingBottom: '0.5rem', minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <header className={shell.header}>
        <div className={shell.logo}>
          <Image className={shell.logoImg} src="/logo.png" alt="شعار تيرانكس" width={40} height={40} />
        </div>
        <div className={shell.title}>
          <strong>تيرانكس</strong>
          <small>● يعمل محليًا بدون إنترنت (PWA)</small>
        </div>
        <Link className={shell.addButton} href="/farm?form=animal">+ إضافة رأس</Link>
        <Link className={shell.backupLink} href="/farm/settings">💾 نسخة احتياطية</Link>
      </header>
      <FarmPwa />
      <main style={{ flex: 1 }}>{children}</main>
      <FarmTabs />
    </div>
  );
}
