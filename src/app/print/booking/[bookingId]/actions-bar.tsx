'use client';

import { useState } from 'react';

/** Screen-only controls: print, PDF, WhatsApp text. Nothing here sends anything by itself. */
export function DocumentActions({ pdfHref, whatsappHref, whatsappText, backHref, pdfUnavailable = false }: Readonly<{
  pdfHref: string; whatsappHref: string; whatsappText: string; backHref: string; pdfUnavailable?: boolean;
}>) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(whatsappText);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="doc-actions" role="toolbar" aria-label="إجراءات الورقة">
      <button type="button" className="doc-btn primary" onClick={() => window.print()}>طباعة</button>
      {pdfUnavailable
        ? <button type="button" className="doc-btn" onClick={() => window.print()}>احفظ PDF من الطباعة</button>
        : <a className="doc-btn" href={pdfHref} download>حمّل PDF</a>}
      <a className="doc-btn" href={whatsappHref} target="_blank" rel="noopener noreferrer">مشاركة واتساب</a>
      <button type="button" className="doc-btn" onClick={copy}>{copied ? 'اتنسخ' : 'انسخ النص'}</button>
      <a className="doc-btn ghost" href={backHref}>رجوع</a>
      {pdfUnavailable
        ? <p className="doc-note">تحميل PDF المباشر مش متاح دلوقتي. اضغط «طباعة» واختار «حفظ كـ PDF».</p>
        : null}
    </div>
  );
}
