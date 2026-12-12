import type { ReactNode } from 'react';
import { FarmTabs } from './_tabs';

export const dynamic = 'force-dynamic';

/** The farm app's shell: a title, the screen, and the four tabs under it. */
export default function FarmLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="stack-lg" style={{ padding: '0.75rem', paddingBottom: '1rem', minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <header className="page-header">
        <div className="page-header-main">
          <p className="muted eyebrow">تيرانكس</p>
          <h1>مزرعتك</h1>
          <p className="muted page-description">
            كل البيانات محفوظة على الجهاز نفسه، والشاشات بتشتغل من غير نت.
          </p>
        </div>
      </header>
      <main style={{ flex: 1 }}>{children}</main>
      <FarmTabs />
    </div>
  );
}
