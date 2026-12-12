'use client';

import { useRef, useState } from 'react';
import { exportBackup, importBackup, type FarmBackup } from './store';

/** نسخة احتياطية: ملف JSON ينزل على الجهاز، ويرجع منه لو المتصفح اتمسح. */
export function BackupScreen() {
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function download() {
    const backup = await exportBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `terranex-backup-${backup.exportedAt.slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice('نزل ملف النسخة الاحتياطية على جهازك.');
  }

  async function restore(file: File) {
    try {
      const parsed = JSON.parse(await file.text()) as FarmBackup;
      if (!parsed || !Array.isArray(parsed.barns) || !Array.isArray(parsed.animals)) {
        setNotice('الملف مش نسخة احتياطية صالحة.');
        return;
      }
      await importBackup(parsed);
      setNotice('رجعت البيانات من الملف. افتح تبويب العنابر تشوفها.');
    } catch {
      setNotice('مقدرتش أقرأ الملف.');
    }
  }

  return (
    <section className="stack-lg">
      <div className="card">
        <h2>نسخة احتياطية</h2>
        <p className="muted">
          بياناتك محفوظة على الجهاز بس. نزّل ملف نسخة احتياطية كل فترة، عشان لو مسحت المتصفح أو غيّرت الموبايل تقدر ترجعها.
        </p>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="button" onClick={() => void download()}>تنزيل نسخة احتياطية (JSON)</button>
          <button type="button" className="button secondary" onClick={() => fileInput.current?.click()}>استيراد نسخة</button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void restore(file);
          }}
        />
        {notice ? <p className="muted" role="status">{notice}</p> : null}
      </div>

      <div className="card">
        <h2>تثبيت التطبيق على الموبايل</h2>
        <ol>
          <li><strong>أندرويد (Chrome):</strong> افتح اللينك، دوس على قائمة المتصفح واختار «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق».</li>
          <li><strong>آيفون (Safari):</strong> افتح اللينك في سفاري، دوس على زر المشاركة واختار «إضافة إلى الشاشة الرئيسية».</li>
          <li>بعد التثبيت هيفتح من الأيقونة زي أي تطبيق، ويشتغل من غير نت.</li>
        </ol>
      </div>
    </section>
  );
}
