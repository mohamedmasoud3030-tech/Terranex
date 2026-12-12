import Link from 'next/link';

/** A path that no longer exists says so in Arabic, and points at the farm app. */
export default function NotFound() {
  return (
    <section className="stack-lg" style={{ padding: '1rem', textAlign: 'center' }}>
      <h1>الصفحة مش موجودة</h1>
      <p className="muted">اللينك ده مش جزء من التطبيق. ارجع للعنابر والقطيع.</p>
      <p><Link className="button" href="/farm">فتح التطبيق</Link></p>
    </section>
  );
}
