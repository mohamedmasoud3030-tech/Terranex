import './globals.css';
import type { Metadata } from 'next';
import { IBM_Plex_Sans_Arabic, Almarai, Cairo } from 'next/font/google';

/* One family per design direction. `preload: false` keeps a direction that is
   not active from costing a download: the browser only fetches the family the
   active theme's --font-ui actually names. */
const calm = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  preload: false,
  variable: '--ff-calm',
});
const warm = Almarai({
  subsets: ['arabic', 'latin'],
  weight: ['400', '700', '800'],
  display: 'swap',
  preload: false,
  variable: '--ff-warm',
});
const graphic = Cairo({
  subsets: ['arabic', 'latin'],
  display: 'swap',
  preload: false,
  variable: '--ff-graphic',
});

export const metadata: Metadata = { title: 'تيرانكس', description: 'نظام تشغيل الاستثمار' };

/* The warm direction is the shipped default: it sits on <html> in the server
   markup, so the interface is warm before any script runs and stays warm for a
   visitor with JavaScript off. Direction and mode are two axes:
   `data-theme` picks the direction, `data-mode` the light/dark build. Keeping
   them apart is what lets the light switch return to the chosen direction
   instead of resetting to the default. `?theme=` / `?mode=` make either one
   shareable for review; unknown values are ignored, so a stray value can never
   leave the interface without tokens. */
const THEME_BOOT =
  "try{var p=new URLSearchParams(location.search);var t=p.get('theme')||localStorage.getItem('tx-theme')||'';var m=p.get('mode')||localStorage.getItem('tx-mode')||'';if(t==='dark'){m='dark';t=''}if(/^(calm|warm|graphic)$/.test(t))document.documentElement.dataset.theme=t;if(m==='dark')document.documentElement.dataset.mode='dark'}catch(e){}";

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" data-theme="warm" suppressHydrationWarning className={`${calm.variable} ${warm.variable} ${graphic.variable}`}>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head>
      <body>{children}</body>
    </html>
  );
}
