#!/usr/bin/env node
/**
 * QA driver for Postcards from Bharat.
 * Loads the game in headless chrome (real wall-clock waits — no virtual time),
 * waits for the stats hook (title contains "calls:"), captures console errors,
 * and screenshots.
 *
 * Usage: node qa-shot.js "<url>" <out.png> [waitExtraMs]
 */
const puppeteer = require(process.env.PUPPETEER_CORE || '/usr/lib/node_modules/puppeteer-core');

const BIN =
  '/home/hatch/.cache/puppeteer/chrome-headless-shell/linux-154.0.8037.57/chrome-headless-shell-linux64/chrome-headless-shell';

async function main() {
  const [url, out, waitExtraMs = '0'] = process.argv.slice(2);
  if (!url || !out) {
    console.error('usage: qa-shot.js <url> <out.png> [waitExtraMs]');
    process.exit(2);
  }
  const errors = [];
  const browser = await puppeteer.launch({
    executablePath: BIN,
    headless: 'shell',
    args: [
      '--no-sandbox',
      '--disable-gpu',
      '--use-gl=swiftshader',
      '--enable-unsafe-swiftshader',
      '--window-size=1280,800',
    ],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    page.on('console', (msg) => {
      const type = msg.type();
      if (type === 'error' || type === 'warning') {
        errors.push(`[${type}] ${msg.text()}`);
      }
    });
    page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`));
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    // wait for the game loop to be running (stats hook writes title)
    try {
      await page.waitForFunction(`document.title.includes('calls:')`, {
        timeout: 240000,
        polling: 1000,
      });
    } catch {
      errors.push(
        '[qa] timed out waiting for game loop (title never got stats)',
      );
    }
    const extra = parseInt(waitExtraMs, 10) || 0;
    if (extra > 0) await new Promise((r) => setTimeout(r, extra));
    await page.screenshot({ path: out });
    const title = await page.title();
    console.log(JSON.stringify({ title, errors: errors.slice(0, 20) }));
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error('FATAL', e.message);
  process.exit(1);
});
