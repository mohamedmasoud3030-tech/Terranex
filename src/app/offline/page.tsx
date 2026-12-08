import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'مفيش اتصال — تيرانكس' };

export default function OfflinePage() {
  return (
    <main className="pilot-main">
      <h1 className="pilot-title">مفيش اتصال</h1>
      <p className="pilot-note">
        النت وقع أو الإشارة ضعيفة. الأرقام اللي شفتها آخر مرة محفوظة على الجهاز، وأول ما الاتصال يرجع الشاشة
        هتتحدث لوحدها.
      </p>
      <p className="pilot-note">افتح التطبيق تاني لما تلاقي شبكة.</p>
    </main>
  );
}
