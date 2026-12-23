import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const showcase = fileURLToPath(new URL('../showcase/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };

async function serveShowcase() {
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const entry = pathname === '/' ? 'index.html' : pathname.slice(1);
    try {
      if (path.basename(entry) !== entry || !types[path.extname(entry)]) throw new Error('Not found');
      const body = await readFile(path.join(showcase, entry));
      res.writeHead(200, { 'Content-Type': types[path.extname(entry)] }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return server;
}

export async function checkShowcase(url) {
  const server = url ? null : await serveShowcase();
  const base = url || `http://127.0.0.1:${server.address().port}/`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const results = await Promise.all([320, 390, 1280, 1366].map(async width => {
      const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'no-preference', serviceWorkers: 'block' });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
      const response = await page.goto(base, { waitUntil: 'networkidle' });
      const layout = () => page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        const clipped = [...document.querySelectorAll('button, a[href], input, select, textarea, summary')].flatMap(control => {
          const box = control.getBoundingClientRect();
          if (!box.width || !box.height || getComputedStyle(control).visibility !== 'visible') return [];
          if (control.type === 'file') return [];
          const label = control.getAttribute('aria-label') || control.innerText || control.id || control.type;
          if (innerWidth <= 640 && control.matches('.mkm-secnav-link')) {
            return control.scrollWidth > control.clientWidth + 1 ? [label] : [];
          }
          if (box.left < -1 || box.right > clientWidth + 1) return [label];
          for (let parent = control.parentElement; parent; parent = parent.parentElement) {
            if (getComputedStyle(parent).overflowX === 'visible') continue;
            const bounds = parent.getBoundingClientRect();
            if (box.left < bounds.left - 1 || box.right > bounds.right + 1) return [label];
          }
          if (control.matches('.mkm-secnav-link') && control.scrollWidth > control.clientWidth + 1) return [label];
          return [];
        });
        return { overflow: scrollWidth - clientWidth, clipped };
      });
      const header = await page.evaluate(async () => {
        await document.fonts.ready;
        const bars = document.querySelectorAll('.mkm-topbar');
        const bar = bars[0];
        const nav = document.querySelector('.mkm-secnav-track');
        const row = nav.closest('.mkm-secnav-inner');
        const pillRows = new Set([...nav.querySelectorAll('.mkm-secnav-link')].map(link => link.offsetTop));
        window.scrollTo({ top: 600, behavior: 'instant' });
        await new Promise(requestAnimationFrame);
        return {
          count: bars.length, position: getComputedStyle(bar).position,
          top: Math.round(bar.getBoundingClientRect().top), height: bar.getBoundingClientRect().height,
          rows: pillRows.size, wrap: getComputedStyle(nav).flexWrap, overflowX: getComputedStyle(row).overflowX,
          heading: getComputedStyle(document.querySelector('h1')).fontFamily,
          body: getComputedStyle(document.body).fontFamily,
          loaded: [...document.fonts].filter(font => font.status === 'loaded').map(font => font.family),
        };
      });
      const cleanUrl = page.url();
      assert.equal(new URL(cleanUrl).hash, '');
      assert.equal(await page.locator('html').evaluate(root => getComputedStyle(root).scrollBehavior), 'smooth');
      const links = page.locator('.mkm-secnav-link');
      for (const link of await links.all()) {
        const hash = await link.getAttribute('href');
        const scrollTarget = await page.locator(hash).evaluate(section => {
          const root = document.documentElement;
          const margin = parseFloat(getComputedStyle(section).scrollMarginTop);
          const padding = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
          const top = window.scrollY + section.getBoundingClientRect().top - margin - padding;
          return Math.max(0, Math.min(top, root.scrollHeight - root.clientHeight));
        });
        await link.click();
        await page.waitForFunction(({ hash, cleanUrl, scrollTarget }) => location.href === cleanUrl &&
          Math.abs(window.scrollY - scrollTarget) <= 1 &&
          document.querySelector(hash).getBoundingClientRect().top >=
          document.querySelector('.mkm-topbar').getBoundingClientRect().bottom - 1 &&
          document.querySelector('.mkm-secnav-link[aria-current="location"]')?.hash === hash,
        { hash, cleanUrl, scrollTarget }, { timeout: 5000 });
        if (width <= 640) {
          await page.waitForFunction(() => {
            const row = document.querySelector('.mkm-secnav-inner').getBoundingClientRect();
            const pill = document.querySelector('.mkm-secnav-link.is-active').getBoundingClientRect();
            return pill.left >= row.left - 1 && pill.right <= row.right + 1;
          });
        }
      }
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      await page.waitForFunction(() => document.querySelector('.mkm-secnav-link[aria-current="location"]')?.hash === '#open-source');
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.waitForFunction(() => document.querySelector('.mkm-secnav-link[aria-current="location"]')?.hash === '#overview');
      const views = { projects: await layout() };
      await page.getByRole('button', { name: 'New project', exact: true }).click({ timeout: 5000 });
      await page.getByRole('dialog', { name: 'New project' }).waitFor();
      views.modal = await layout();
      await page.locator('#sc-modal-close').click();
      await page.locator('[data-tab="hub"]:visible').click();
      await page.locator('.hub-metrics').waitFor();
      await page.locator('.build-gates summary').click();
      await page.locator('[data-veto-cmd="vercel --prod"]').click();
      assert.match(await page.locator('.gate-result').first().textContent(), /vercel-production-deploy/);
      await page.locator('.build-gates summary').click();
      await page.locator('[data-readback="missing"]').click();
      assert.match(await page.locator('.gate-result').last().textContent(), /missing/i);
      views.hub = await layout();
      const result = { width, status: response.status(), header, views, errors };
      await page.close();
      return result;
    }));
    for (const result of results) console.log(JSON.stringify(result));
    for (const { width, status, header, views, errors } of results) {
      assert.equal(status, 200, `${width}px response`);
      assert.deepEqual(errors, [], `${width}px browser errors`);
      assert.equal(header.count, 1, `${width}px topbar count`);
      assert.equal(header.position, 'sticky');
      assert.equal(header.top, 0);
      if (width <= 640) {
        assert.equal(header.rows, 1, `${width}px section navigation row count`);
        assert.equal(header.wrap, 'nowrap');
        assert.equal(header.overflowX, 'auto');
        assert.ok(header.height <= 115, `${width}px topbar height`);
      }
      assert.match(header.heading, /Caudex/);
      assert.match(header.body, /Inter/);
      assert.ok(['Caudex', 'Inter'].every(font => header.loaded.includes(font)), `${width}px font loads`);
      for (const [view, layout] of Object.entries(views)) {
        assert.deepEqual(layout, { overflow: 0, clipped: [] }, `${width}px ${view} layout`);
      }
    }
  } finally {
    await browser?.close();
    server?.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await checkShowcase(process.argv[2]);
}
