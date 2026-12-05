#!/usr/bin/env node
/**
 * Live check of the first-run guide and the demo showcase, on a 390px phone.
 *
 * Runs the real application against the offline mock (see README.md), with the
 * mock's opt-in write emulation on so the two buttons actually execute the
 * server actions and the screens re-render from what was written:
 *
 *   empty farm → fill demo data → animals + bookings → clear → empty farm
 *
 * For each state it records horizontal overflow, the smallest tap target and a
 * screenshot. Requires puppeteer-core and a chromium binary:
 *
 *   PUPPETEER_MODULE=/tmp/tn/node_modules/puppeteer-core \
 *   CHROME_PATH=/usr/bin/google-chrome \
 *     node scripts/ui-preview/first-run-flow.mjs /tmp/first-run-shots
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const puppeteer = (await import(process.env.PUPPETEER_MODULE ?? 'puppeteer-core')).default;
const BASE = process.env.PREVIEW_BASE ?? 'http://127.0.0.1:3000';
const OUT = process.argv[2] ?? '/tmp/first-run-shots';
mkdirSync(OUT, { recursive: true });

const cookie = execFileSync(
  'node',
  [path.join(path.dirname(new URL(import.meta.url).pathname), 'mock-supabase.mjs'), '--print-cookie'],
  { env: process.env },
).toString().trim();
const [cookieName, ...rest] = cookie.split('=');
const cookieValue = rest.join('=');

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--font-render-hinting=none'],
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.setCookie({ name: cookieName, value: cookieValue, domain: '127.0.0.1', path: '/' });

const consoleErrors = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 300));
});

const report = [];
async function capture(label, file) {
  const audit = await page.evaluate(() => {
    const doc = document.documentElement;
    const interactive = [...document.querySelectorAll('a,button,input,select,textarea,summary')];
    let smallest = null;
    for (const element of interactive) {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (element.type === 'hidden') continue;
      if (smallest === null || rect.height < smallest) smallest = Math.round(rect.height);
    }
    const text = document.body.innerText;
    return {
      url: location.pathname,
      overflowX: doc.scrollWidth - doc.clientWidth,
      smallestTapTarget: smallest,
      h1: document.querySelectorAll('h1').length,
      h2: document.querySelectorAll('h2').length,
      hasFillButton: text.includes('املأ بيانات تجريبية'),
      hasClearButton: text.includes('امسح بيانات العرض'),
      hasFirstRun: text.includes('الخطوات الأولى'),
      hasDemoBanner: text.includes('بيانات توضيحية اصطناعية'),
      text: text.replace(/\s+/g, ' ').slice(0, 240),
    };
  });
  await page.screenshot({ path: path.join(OUT, `${file}.png`), fullPage: true });
  report.push({ label, file: path.join(OUT, `${file}.png`), ...audit });
  console.log(`${label.padEnd(24)} ovf=${audit.overflowX} tap=${audit.smallestTapTarget} fill=${audit.hasFillButton} clear=${audit.hasClearButton} steps=${audit.hasFirstRun}`);
  return audit;
}

async function clickButton(text) {
  const clicked = await page.evaluate((label) => {
    const button = [...document.querySelectorAll('button')].find((element) => element.textContent.includes(label));
    if (!button) return false;
    button.click();
    return true;
  }, text);
  if (!clicked) throw new Error(`button not found: ${text}`);
}

// 1. A farm with nothing in it.
await page.goto(`${BASE}/livestock`, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => document.body.innerText.includes('املأ بيانات تجريبية'), { timeout: 60000 });
await capture('1. مزرعة فاضية', '01-empty');

// 2. Fill the demo showcase.
await clickButton('املأ بيانات تجريبية');
await page.waitForFunction(() => document.body.innerText.includes('مزرعة العرض'), { timeout: 60000 });
await capture('2. بعد ملء العرض', '02-filled');

// 3. The animals screen the guide points at.
const animalsHref = await page.evaluate(() => {
  const link = [...document.querySelectorAll('a')].find((element) => element.getAttribute('href')?.includes('/livestock/animals'));
  return link?.getAttribute('href') ?? null;
});
if (!animalsHref) throw new Error('the first-run guide did not link to the animals screen');
await page.goto(`${BASE}${animalsHref}`, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => document.body.innerText.includes('101'), { timeout: 60000 });
await capture('3. سجل الحيوانات', '03-animals');
const animalsText = await page.evaluate(() => document.body.innerText);
for (const needle of ['101', '102', '103']) {
  if (!animalsText.includes(needle)) throw new Error(`the demo data is missing on the animals screen: ${needle}`);
}

// The bookings panel is a tab away from the register panel the guide linked to.
await page.goto(`${BASE}${animalsHref.replace(/#.*$/, '')}#bookings`, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => document.body.innerText.includes('عميل تجريبي'), { timeout: 60000 });
await capture('3b. الحجوزات', '03b-bookings');

// 4. Clear it again.
await page.goto(`${BASE}/livestock`, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => document.body.innerText.includes('امسح بيانات العرض'), { timeout: 60000 });
await clickButton('امسح بيانات العرض');
await page.waitForFunction(() => document.body.innerText.includes('لا توجد مشاريع ثروة حيوانية'), { timeout: 60000 });
await capture('4. بعد المسح', '04-cleared');

await browser.close();
writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ report, consoleErrors }, null, 2));
if (consoleErrors.length > 0) console.log('console errors:', consoleErrors.slice(0, 5));
console.log('report:', path.join(OUT, 'report.json'));
