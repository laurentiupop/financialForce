import { chromium } from 'playwright-core';
// Regenerates docs/screenshots/*.png from the demo data.
// Usage:  python3 -m http.server 8080 &   npm i playwright-core   node scripts/screenshots.mjs
// (needs a Chromium that Playwright can launch: `npx playwright-core install chromium`)
import { fileURLToPath } from 'node:url';
const OUT = fileURLToPath(new URL('../docs/screenshots', import.meta.url));
const BASE = process.env.BASE_URL || 'http://localhost:8080/';
const browser = await chromium.launch();
const mk = async (w, h, scheme = 'light') => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(BASE);
  return page;
};
const tab = async (p, n) => { await p.click(`#side button[data-tab=${n}]`); await p.waitForTimeout(250); };
const demo = async (p) => { await p.click('[data-act=demo-load]'); await p.waitForSelector('.insights li'); await p.waitForTimeout(300); };

// 1+2 overview, light and dark
let p = await mk(1280, 1480);
await demo(p); await p.screenshot({ path: `${OUT}/overview-light.png` });
await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(200); await p.screenshot({ path: `${OUT}/overview-dark.png` });

// 3 assistant (offline answers)
await tab(p, 'assistant');
for (const [i, q] of ['How much did I spend on groceries last month?', 'Which budgets am I close to exceeding?', 'What recurring subscriptions do I pay, and what do they cost per year?'].entries()) {
  await p.fill('input[name=q]', q); await p.click('#go');
  await p.waitForFunction((n) => document.querySelectorAll('.msg.bot').length >= n, i + 1);
}
await p.emulateMedia({ colorScheme: 'light' }); await p.setViewportSize({ width: 1280, height: 1320 }); await p.waitForTimeout(300);
await p.screenshot({ path: `${OUT}/assistant-offline.png` });

// 4 investments, 5 guide, 6 goals
await tab(p, 'investments'); await p.setViewportSize({ width: 1280, height: 980 }); await p.waitForTimeout(200); await p.screenshot({ path: `${OUT}/investments.png` });
await tab(p, 'guide'); await p.setViewportSize({ width: 1280, height: 1500 }); await p.waitForTimeout(200); await p.screenshot({ path: `${OUT}/guide.png` });
await p.context().close();

// 7 bank statement import on a clean profile (no demo mixed in)
p = await mk(1280, 1180);
await p.click('[data-go=transactions]'); await p.waitForSelector('[data-act=import-eu]');
await p.click('[data-act=import-eu]'); await p.waitForSelector('#rows tr'); await p.waitForTimeout(300);
await p.screenshot({ path: `${OUT}/import-statement.png` });
await p.context().close();

// 8 mobile
p = await mk(390, 900);
await demo(p); await p.screenshot({ path: `${OUT}/mobile-overview.png`, fullPage: false });
await browser.close();
