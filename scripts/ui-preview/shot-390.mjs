#!/usr/bin/env node
/**
 * Unscaled full-page mobile screenshots at a 390px viewport (the phone width
 * the pilot review uses). Unlike snapshot.mjs this keeps the file at 390 logical
 * px (780 at deviceScaleFactor 2) instead of scaling the page down to fit, and
 * it freezes sticky headers so a full-page shot does not paint the bar twice.
 *
 *   PUPPETEER_MODULE=... CHROME_PATH=... node scripts/ui-preview/shot-390.mjs [outDir]
 */
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const puppeteer = (await import(process.env.PUPPETEER_MODULE ?? 'puppeteer-core')).default;
const cookieRaw = execFileSync('node', [new URL('./mock-supabase.mjs', import.meta.url).pathname, '--print-cookie']).toString().trim();
const idx = cookieRaw.indexOf('=');
const name = cookieRaw.slice(0, idx), value = cookieRaw.slice(idx + 1);
const LS = '33333333-3333-4333-8333-333333333333';
const OUT = process.argv[2] ?? '/tmp/ui-390';
mkdirSync(OUT, { recursive: true });
const targets = [
  ['/projects/' + LS + '/livestock/inventory', OUT + '/inventory-390.png'],
  ['/projects/' + LS + '/livestock/inventory/issue', OUT + '/inventory-issue-390.png'],
];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await browser.defaultBrowserContext().setCookie({ name, value, domain: '127.0.0.1', path: '/' });
for (const [route, out] of targets) {
  await page.goto('http://127.0.0.1:3000' + route, { waitUntil: 'networkidle0' });
  // Full-page capture: a sticky header would be painted at its scroll offset in
  // the middle of the image. Freeze it for the shot only.
  await page.addStyleTag({ content: '.app-shell__bar, header, [data-sticky], .sticky { position: static !important; }' });
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  await page.screenshot({ path: out, fullPage: true });
  console.log(route, 'scroll', w + 'x' + h, '->', out);
}
await browser.close();
