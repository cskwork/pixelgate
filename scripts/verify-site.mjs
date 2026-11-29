import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SITE_DIR = path.join(ROOT, 'site');
const EVIDENCE_DIR = path.join(ROOT, 'evidence');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

const externalUrl = process.argv[2] || '';
let server = null;
let targetOrigin = externalUrl.replace(/\/+$/, '');

if (!targetOrigin) {
  server = http.createServer(async (req, res) => {
    const p = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    const rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
    const full = path.resolve(SITE_DIR, rel);
    if (!full.startsWith(SITE_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
    try {
      const buf = await fs.readFile(full);
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(buf);
    } catch {
      res.writeHead(404); res.end('Not Found');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  targetOrigin = `http://127.0.0.1:${server.address().port}`;
}

await fs.mkdir(EVIDENCE_DIR, { recursive: true });
const browser = await chromium.launch({ headless: true });
const consoleErrors = [];
const pageErrors = [];

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(e.message));

  const checks = [];
  const viewports = [
    ['site-desktop-1440', 1440, 900],
    ['site-mobile-390', 390, 844],
    ['site-zoom200-720', 720, 450]
  ];

  for (const [label, width, height] of viewports) {
    await page.setViewportSize({ width, height });
    const resp = await page.goto(targetOrigin, { waitUntil: 'networkidle' });
    assert.equal(resp.status(), 200, `${label} HTTP status ${resp.status()}`);
    await page.waitForTimeout(200);

    const metrics = await page.evaluate(() => {
      const overflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      const bodyFs = parseFloat(getComputedStyle(document.body).fontSize);
      const bodyLh = Math.round((parseFloat(getComputedStyle(document.body).lineHeight) / bodyFs) * 100) / 100;
      const tooSmallText = [];
      const tooSmallTargets = [];
      for (const el of document.querySelectorAll('body *')) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const tag = el.tagName.toLowerCase();
        if (['p', 'span', 'a', 'button', 'label', 'li', 'h1', 'h2', 'h3', 'dt', 'dd'].includes(tag) && (el.textContent || '').trim()) {
          const fs = parseFloat(cs.fontSize);
          if (fs < 13.9) tooSmallText.push({ tag, text: el.textContent.trim().slice(0, 24), fs });
        }
        if (['button', 'a', 'select'].includes(tag)) {
          if (rect.height < 43.5) tooSmallTargets.push({ tag, text: el.textContent.trim().slice(0, 24), h: Math.round(rect.height) });
        }
      }
      const primaryBtn = document.querySelector('.hero .btn-primary');
      const primaryHeight = primaryBtn ? Math.round(primaryBtn.getBoundingClientRect().height) : null;
      return { overflow, bodyFs, bodyLh, tooSmallText, tooSmallTargets, primaryHeight };
    });

    assert.equal(metrics.overflow, 0, `${label} overflow=${metrics.overflow}`);
    assert.ok(metrics.bodyFs >= 16, `${label} bodyFs=${metrics.bodyFs}`);
    assert.ok(metrics.bodyLh >= 1.5, `${label} bodyLh=${metrics.bodyLh}`);
    assert.equal(metrics.tooSmallText.length, 0, `${label} tooSmallText=${JSON.stringify(metrics.tooSmallText)}`);
    assert.equal(metrics.tooSmallTargets.length, 0, `${label} tooSmallTargets=${JSON.stringify(metrics.tooSmallTargets)}`);
    assert.ok(metrics.primaryHeight >= 48, `${label} primaryHeight=${metrics.primaryHeight}`);

    await page.screenshot({ path: path.join(EVIDENCE_DIR, `${label}.png`), fullPage: false });
    checks.push({ label, ...metrics });
  }

  // 샘플 리포트 직접 접속 검증
  const sampleResp = await page.goto(`${targetOrigin}/samples/commerce-report.html`, { waitUntil: 'networkidle' });
  assert.equal(sampleResp.status(), 200, 'sample report HTTP 200 expected');
  const sampleTitle = await page.title();
  assert.ok(sampleTitle.includes('픽셀게이트'), `unexpected sample title: ${sampleTitle}`);

  // 메인 페이지 돌아와서 베타 신청 모달 동작 + GitHub 이슈 URL 생성 검증
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(targetOrigin, { waitUntil: 'networkidle' });
  await page.click('.top-actions [data-open-beta]');
  await page.waitForTimeout(150);
  await page.fill('#beta-org', '스튜디오 A');
  await page.fill('#beta-needs', '반응형 4해상도 및 납품 PDF');
  await page.evaluate(() => { window.open = () => null; });
  await page.click('#submit-beta');
  await page.waitForTimeout(150);
  const issueHref = await page.locator('#beta-status a').getAttribute('href');
  assert.ok(issueHref && issueHref.startsWith('https://github.com/cskwork/pixelgate/issues/new?'), `unexpected issueHref: ${issueHref}`);
  assert.ok(issueHref.includes('template=paid-beta.yml'));
  assert.ok(!issueHref.includes('contact='), `PII contact param leaked: ${issueHref}`);
  assert.ok(issueHref.includes('org_name='));

  await page.keyboard.press('Escape');
  assert.equal(consoleErrors.length, 0, `consoleErrors=${JSON.stringify(consoleErrors)}`);
  assert.equal(pageErrors.length, 0, `pageErrors=${JSON.stringify(pageErrors)}`);

  console.log(JSON.stringify({ status: 'SITE_VERIFIED', origin: targetOrigin, checks, issueHref }, null, 2));
} finally {
  await browser.close();
  if (server) server.close();
}
