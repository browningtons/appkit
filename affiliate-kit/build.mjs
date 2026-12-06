// Creator welcome PDF: one page for every creator, plus a playbook page for
// their platform (segment). Brand and product come from apps/<app>/app.json;
// the creator's terms come from a creator file.
//
//   node affiliate-kit/build.mjs <app> <creator.json> [--png]
//   → affiliate-kit/out/<app>-welcome-<ref>.pdf
//
// Needs Playwright (`npm i -D playwright`, or NODE_PATH pointing at a global one).
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const [appId, creatorPath] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!appId || !creatorPath) {
  console.error('usage: node affiliate-kit/build.mjs <app> <creator.json> [--png]');
  process.exit(1);
}

// Each segment is segments/<name>.html; the label goes in the page-1 badge.
const SEGMENTS = { youtube: 'YouTube Creator' };

const appDir = join(here, 'apps', appId);
const app = JSON.parse(readFileSync(join(appDir, 'app.json'), 'utf8'));
const c = JSON.parse(readFileSync(resolve(creatorPath), 'utf8'));
if (c.segment && !SEGMENTS[c.segment]) throw new Error(`unknown segment "${c.segment}"`);

const money = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
const discountedYear = app.yearlyPrice * (1 - c.buyerDiscountPct / 100);
const vars = {
  ...c,
  app,
  appDir: pathToFileURL(appDir).href,
  fontDir: pathToFileURL(join(here, 'fonts')).href,
  yearlyPrice: money(app.yearlyPrice),
  monthlyPrice: money(app.monthlyPrice),
  discountedYear: money(discountedYear),
  earnPerYearly: (discountedYear * c.commissionPct / 100).toFixed(2),
  linkText: `${app.domain}/?ref=${c.ref}`,
  segmentLabel: SEGMENTS[c.segment] ?? 'Creator',
  productFactsHtml: app.productFacts.map((f) => `<li>${f}</li>`).join('\n        '),
  videoIdeasHtml: (app.youtube?.videoIdeas ?? [])
    .map((v) => `<div class="idea"><div class="k">${v.kind}</div><div class="t">${v.title}</div><div class="d">${v.body}</div></div>`)
    .join('\n      '),
};

// {{a.b.c}} → vars.a.b.c; a missing value is an error, never a blank.
const render = (tpl) => tpl.replace(/\{\{([\w.]+)\}\}/g, (_, path) => {
  const v = path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), vars);
  if (v === undefined || typeof v === 'object') throw new Error(`template needs "${path}"`);
  return String(v);
});
vars.segmentPage = c.segment ? render(readFileSync(join(here, 'segments', `${c.segment}.html`), 'utf8')) : '';
const html = render(readFileSync(join(here, 'template.html'), 'utf8'));

const outDir = join(here, 'out');
mkdirSync(outDir, { recursive: true });
const out = join(outDir, `${appId}-welcome-${c.ref}.pdf`);
const page = join(outDir, `.render-${appId}-${c.ref}.html`);
writeFileSync(page, html);

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const tab = await browser.newPage();
await tab.goto(pathToFileURL(page).href, { waitUntil: 'networkidle' });
await tab.pdf({ path: out, format: 'Letter', printBackground: true, preferCSSPageSize: true });
if (process.argv.includes('--png')) {
  await tab.setViewportSize({ width: 816, height: 1056 });
  await tab.screenshot({ path: out.replace(/\.pdf$/, '.png'), fullPage: true });
}
await browser.close();
if (existsSync(page)) rmSync(page);
console.log(out);
