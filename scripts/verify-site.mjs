import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { CASES } from '../test/fixtures/cases.mjs';
import { siteCopies } from './build-site.mjs';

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

for (const { file, content } of await siteCopies()) {
  const current = await fs.readFile(file, 'utf8').catch(() => '');
  assert.equal(current, content, `${path.relative(ROOT, file)} 사본이 오래됨. npm run build:site 필요`);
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

  // '그림에서 보기'를 처음 한 번만 눌러도 번호가 화면 안에 있어야 하고, 끊긴 단어는 실제로 끊긴 너비의 그림으로 가야 한다
  const links = await page.$$eval('.issue-meta a', (els) => els.map((el) => el.hash));
  assert.ok(links.length > 0, '샘플 리포트에 그림으로 가는 링크가 없음');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const hash of links) {
    await page.goto('about:blank');
    await page.goto(`${targetOrigin}/samples/commerce-report.html`, { waitUntil: 'load' });
    await page.locator(`.issue-meta a[href="${hash}"]`).click();
    await page.waitForFunction((h) => document.querySelector(h).matches(':target'), hash);
    // 부드러운 스크롤이 멈출 때까지 기다린다
    await page.evaluate(() => new Promise((resolve) => {
      let last = -1;
      const timer = setInterval(() => {
        if (window.scrollY === last) { clearInterval(timer); resolve(); }
        last = window.scrollY;
      }, 150);
    }));
    const arrived = await page.evaluate((h) => {
      const pin = document.querySelector(h);
      const { top, bottom } = pin.getBoundingClientRect();
      const text = document.querySelector(h.replace('pin', 'issue')).querySelector('h3').textContent;
      return { inView: top >= 0 && bottom <= window.innerHeight, top: Math.round(top), brokenAt: text.match(/(\d+px) 너비에서 두 줄로/)?.[1], figure: pin.closest('figure').textContent };
    }, hash);
    assert.ok(arrived.inView, `${hash} 번호가 화면 밖에 있음(위에서 ${arrived.top}px)`);
    if (arrived.brokenAt) assert.ok(arrived.figure.includes(arrived.brokenAt), `${hash}이 ${arrived.brokenAt}이 아닌 그림으로 감`);
  }

  // 시안과 실제 화면은 같은 배율이어야 크기 차이가 거꾸로 보이지 않는다
  const sameScale = (a, b, where) => assert.ok(Math.abs(a / b - 1) < 0.01, `${where} 배율이 다름: 시안 ${a}, 화면 ${b}`);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const [design, built] = await page.$$eval('.compare-grid img', (imgs) => imgs.map((img) => img.getBoundingClientRect().width / Number(img.getAttribute('width') || img.naturalWidth)));
    sameScale(design, built, `리포트 ${width}px`);
    await page.goto(targetOrigin, { waitUntil: 'networkidle' });
    if (width === 390) {
      const scales = await page.evaluate(() => {
        const img = document.querySelector('#pg-reference-image');
        return [img.getBoundingClientRect().width / img.naturalWidth, document.querySelector('#pg-frame').getBoundingClientRect().width / 1280];
      });
      sameScale(...scales, '휴대폰 첫 화면');
    }
    await page.goto(`${targetOrigin}/samples/commerce-report.html`, { waitUntil: 'load' });
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // 사이트에 실린 지시서는 샘플 리포트의 내용과 같아야 하고, 정답 화면 개수는 저장소와 같아야 한다
  const reportPrompt = await page.locator('#ai-fix-prompt').textContent();
  await page.goto(targetOrigin, { waitUntil: 'networkidle' });
  assert.equal(await page.locator('#sample-prompt-code').textContent(), reportPrompt, '지시서가 샘플 리포트와 다름. npm run build:site 필요');
  assert.match(reportPrompt, /http:\/\/127\.0\.0\.1:4173\/demo\/commerce/, '샘플의 주소가 설치 안내와 다름');
  for (const kind of ['all', 'clean', 'defect', 'hold']) {
    const expected = CASES.filter((c) => kind === 'all' || c.kind === kind).length;
    assert.equal(await page.locator(`[data-case-count="${kind}"]`).textContent(), String(expected), `정답 화면 개수(${kind})`);
  }

  const reportCount = await page.locator('#report-count').textContent();
  assert.ok(reportPrompt.includes(`총 ${reportCount}건`), `첫 화면의 전체 리포트 건수(${reportCount})가 샘플과 다름`);

  // 번호가 표시한 요소의 글자를 가리지 않아야 한다
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto(targetOrigin, { waitUntil: 'networkidle' });
    await page.waitForSelector('.pg-num', { state: 'attached' });
    const covering = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('.pg-pin')].map((el) => el.getBoundingClientRect());
      return [...document.querySelectorAll('.pg-num')].filter((el, i) => el.getBoundingClientRect().right > boxes[i].left + 1).map((el) => el.textContent);
    });
    assert.deepEqual(covering, [], `${width}px에서 글자를 가린 번호`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(targetOrigin, { waitUntil: 'networkidle' });

  // 좁은 화면에서 붙어 있는 제목이 건수 설명을 덮거나 조절 줄이 칸 밖으로 잘리면 안 된다
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(targetOrigin, { waitUntil: 'networkidle' });
    const { headBottom, textTop, cut } = await page.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('#pg-scope'));
      const right = document.querySelector('.pg-bar').getBoundingClientRect().right;
      return {
        headBottom: document.querySelector('#pg-verdict').getBoundingClientRect().bottom,
        textTop: Math.min(...[...range.getClientRects()].map((r) => r.top)),
        cut: [...document.querySelectorAll('.pg-bar .seg span, .pg-bar .seg small')].filter((el) => el.getBoundingClientRect().right > right).map((el) => el.textContent)
      };
    });
    assert.ok(textTop >= headBottom, `${width}px에서 제목(아래쪽 ${headBottom})이 건수 설명(위쪽 ${textTop})을 덮음`);
    assert.deepEqual(cut, [], `${width}px에서 잘린 조절 항목`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(targetOrigin, { waitUntil: 'networkidle' });

  // 체험판: 처음 상태에는 결함이, 모두 고친 뒤에는 모든 너비에서 결함이 없어야 한다
  const verdict = page.locator('#pg-verdict');
  const setRange = (id, value) => page.locator(id).evaluate((el, v) => {
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const verdictIs = (text) => page.waitForFunction((t) => document.querySelector('#pg-verdict').textContent === t, text, { timeout: 5000 })
    .catch(async () => assert.fail(`체험판 판정: "${text}" 기대, 실제 "${await verdict.textContent()}"`));
  await verdictIs('고칠 결함 5건');
  // 휴대폰에서도 같은 예시는 같은 건수로 시작하고, 시안과 결함 세 건을 먼저 보여 준다
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: 'networkidle' });
  await verdictIs('고칠 결함 5건');
  assert.equal(await page.locator('#pg-reference').isVisible(), true, '휴대폰에 시안이 보이지 않음');
  assert.equal(await page.locator('#pg-list li:visible').count(), 3, '휴대폰에서 처음 보이는 결함 수');
  await page.click('#pg-more');
  assert.ok(await page.locator('#pg-list li:visible').count() > 3, '모두 보기가 목록을 펼치지 않음');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.click('#pg-repaired');
  for (const width of ['1280', '768', '375']) {
    await page.check(`input[name="pg-width"][value="${width}"]`, { force: true });
    await verdictIs('고칠 결함이 없습니다');
  }
  await setRange('#pg-title', 25);
  await verdictIs('고칠 결함이 없습니다');
  await setRange('#pg-title', 26);
  await verdictIs('고칠 결함 1건');
  assert.match(await page.locator('#pg-list li').first().textContent(), /글자 크기 허용오차 ±1px/, '적용한 글자 크기 기준이 보이지 않음');
  await page.check('input[name="pg-tolerance"][value="relaxed"]', { force: true });
  await verdictIs('고칠 결함이 없습니다');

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
