import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createAppServer } from '../src/server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const EVIDENCE_DIR = path.join(ROOT, 'evidence');

async function runMcpStdioCheck(targetUrl) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'src/mcp/server.mjs')], {
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let outBuf = '';
    const responses = new Map();

    child.stdout.on('data', (chunk) => {
      outBuf += chunk.toString('utf8');
      const lines = outBuf.split('\n');
      outBuf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.id !== undefined) responses.set(msg.id, msg);
        } catch {}
      }
    });

    const send = (obj) => child.stdin.write(JSON.stringify(obj) + '\n');

    async function waitId(id, timeoutMs = 30000) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        if (responses.has(id)) return responses.get(id);
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error(`MCP timeout waiting for id=${id}`);
    }

    (async () => {
      try {
        send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'verify-e2e', version: '0.1.0' } } });
        const initRes = await waitId(1);
        assert.equal(initRes.result.serverInfo.name, 'pixelgate-mcp');

        send({ jsonrpc: '2.0', method: 'notifications/initialized' });
        send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
        const listRes = await waitId(2);
        assert.equal(listRes.result.tools.length, 1, '경량 MCP는 핵심 툴 1종만 노출해야 함');
        assert.equal(listRes.result.tools[0].name, 'run_qa_audit');

        send({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'run_qa_audit',
            arguments: {
              figma_url: 'demo://commerce-detail',
              target_url: targetUrl,
              tolerance_preset: 'standard',
              viewports: [375, 1280]
            }
          }
        });
        const callRes = await waitId(3, 45000);
        assert.ok(!callRes.result.isError, `MCP tool error: ${JSON.stringify(callRes)}`);
        const payload = JSON.parse(callRes.result.content[0].text);
        assert.ok(payload.summary.filteredNoiseCount >= 3, `1px 오탐 필터 3건 이상 기대, 실제 ${payload.summary.filteredNoiseCount}`);
        assert.ok(payload.summary.totalIssues >= 5, `실제 결함 5건 이상 기대, 실제 ${payload.summary.totalIssues}`);
        assert.ok(payload.aiFixPrompt.includes('픽셀게이트 AI 수정 지시서'));
        await fs.access(payload.reportPath);

        child.kill();
        resolve(payload);
      } catch (err) {
        child.kill();
        reject(err);
      }
    })();
  });
}

async function runDesignGateAudit(page, url, label, width, height, shotFile) {
  await page.setViewportSize({ width, height });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(150);

  const check = await page.evaluate(() => {
    const overflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
    const bodyFs = parseFloat(getComputedStyle(document.body).fontSize);
    const bodyLh = parseFloat(getComputedStyle(document.body).lineHeight) / bodyFs;
    const tooSmallText = [];
    const tooSmallTargets = [];

    for (const el of document.querySelectorAll('body *')) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const tag = el.tagName.toLowerCase();

      if (['p', 'span', 'a', 'button', 'label', 'li', 'h1', 'h2', 'h3', 'summary'].includes(tag) && (el.textContent || '').trim()) {
        const fs = parseFloat(cs.fontSize);
        if (fs < 13.9) tooSmallText.push({ tag, text: el.textContent.trim().slice(0, 20), fs });
      }
      if (['button', 'a', 'select', 'summary'].includes(tag)) {
        if (rect.height < 43.5) tooSmallTargets.push({ tag, text: el.textContent.trim().slice(0, 20), h: Math.round(rect.height) });
      }
    }
    const primaryBtn = document.querySelector('.btn-primary');
    const primaryHeight = primaryBtn ? Math.round(primaryBtn.getBoundingClientRect().height) : null;

    return { overflow, bodyFs, bodyLh: Math.round(bodyLh * 100) / 100, tooSmallText, tooSmallTargets, primaryHeight };
  });

  await page.screenshot({ path: path.join(EVIDENCE_DIR, shotFile), fullPage: false });
  return { label, width, height, ...check };
}

await fs.mkdir(EVIDENCE_DIR, { recursive: true });
const server = createAppServer({ host: '127.0.0.1', port: 0 });
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const origin = `http://127.0.0.1:${port}`;

const consoleErrors = [];
const pageErrors = [];
const browser = await chromium.launch({ headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(e.message));

  // 1. DESIGN.md §7 다중 뷰포트 & 200% 줌(720x450) 검증
  const vpChecks = [];
  vpChecks.push(await runDesignGateAudit(page, origin, 'desktop-1440', 1440, 900, '01-desktop-1440.png'));
  vpChecks.push(await runDesignGateAudit(page, origin, 'wide-1920', 1920, 1080, '02-wide-1920.png'));
  vpChecks.push(await runDesignGateAudit(page, origin, 'mobile-390', 390, 844, '03-mobile-390.png'));
  vpChecks.push(await runDesignGateAudit(page, origin, 'zoom200-720', 720, 450, '04-zoom200-720.png'));

  for (const c of vpChecks) {
    assert.equal(c.overflow, 0, `${c.label} horizontal overflow: ${c.overflow}`);
    assert.ok(c.bodyFs >= 16, `${c.label} body fontSize < 16: ${c.bodyFs}`);
    assert.ok(c.bodyLh >= 1.5, `${c.label} lineHeight < 1.5: ${c.bodyLh}`);
    assert.equal(c.tooSmallText.length, 0, `${c.label} text < 14px: ${JSON.stringify(c.tooSmallText)}`);
    assert.equal(c.tooSmallTargets.length, 0, `${c.label} targets < 44px: ${JSON.stringify(c.tooSmallTargets)}`);
    if (c.primaryHeight !== null) assert.ok(c.primaryHeight >= 48, `${c.label} primary CTA < 48px: ${c.primaryHeight}`);
  }

  // 2. 실제 UI 버튼 클릭 → 3중 검수 실행 → 요약/AI 수정 지시서/전체 리포트/모달 상태 검증
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin, { waitUntil: 'networkidle' });
  await page.click('#btn-run-audit');
  await page.waitForSelector('#result-ready:not([hidden])', { timeout: 45000 });
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '05-audit-result-1440.png'), fullPage: false });

  const summaryText = await page.locator('#res-summary').textContent();
  assert.ok(summaryText.includes('작은 차이라서 제외'), '제외한 차이 요약 표시 누락');

  // 전체 리포트 탭 이동 및 리포트 단독 페이지 캡처
  const reportHref = await page.locator('#btn-download-html').getAttribute('href');
  assert.ok(reportHref && reportHref.startsWith('/reports/'), '리포트 URL 누락');
  await page.click('#btn-open-full-report');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '06-report-tab-1440.png'), fullPage: false });

  const reportPage = await context.newPage();
  await reportPage.setViewportSize({ width: 1440, height: 900 });
  await reportPage.goto(`${origin}${reportHref}`, { waitUntil: 'networkidle' });
  await reportPage.screenshot({ path: path.join(EVIDENCE_DIR, '07-standalone-report-top.png'), fullPage: false });
  await reportPage.screenshot({ path: path.join(EVIDENCE_DIR, '08-standalone-report-full.png'), fullPage: true });
  await reportPage.close();

  // 새로고침한 뒤에도 방금 만든 리포트가 열리고, 다른 메뉴를 거쳐도 다시 찾을 수 있어야 한다
  const opensLatest = async (step) => {
    await page.waitForSelector('#report-list a[aria-current]', { timeout: 5000 });
    assert.equal(await page.locator('#report-empty').isVisible(), false, `${step}: 저장된 리포트가 없다고 나옴`);
    await page.waitForFunction((href) => document.querySelector('#report-frame').contentWindow.location.pathname === href, reportHref, { timeout: 5000 });
  };
  await page.reload({ waitUntil: 'networkidle' });
  await opensLatest('새로고침');
  await page.goto(origin, { waitUntil: 'networkidle' });
  assert.equal(await page.locator('#btn-last-report').isVisible(), true, '검수 화면에 마지막 리포트 링크가 없음');
  await page.click('.rail-btn[data-view="report"]');
  await opensLatest('다시 접속');

  // 그림의 번호를 누르면 설명으로, 설명에서 다시 그림으로 이동해야 한다
  const report = page.frameLocator('#report-frame');
  await report.locator('#pin-2').click();
  await report.locator('#issue-2:target').waitFor({ timeout: 3000 });
  await report.locator('#issue-2 a[href="#pin-2"]').click();
  await report.locator('#pin-2:target').waitFor({ timeout: 3000 });

  // 요금 탭 + <dialog> 모달 열기/제출/Escape 복원 검증
  await page.click('.rail-btn[data-view="pricing"]');
  await page.waitForTimeout(200);
  await page.click('#btn-open-beta');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '09-beta-dialog-1440.png'), fullPage: false });
  await page.fill('#beta-email', 'qa-test@agency.kr');
  await page.fill('#beta-note', '에이전시 4개 해상도 자동 검수 테스트');
  await page.click('#submit-beta');
  await page.waitForTimeout(300);
  const betaStatus = await page.locator('#beta-status').textContent();
  assert.ok(betaStatus.includes('저장되었습니다'), `베타 저장 상태 불일치: ${betaStatus}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const dialogOpenAfterEsc = await page.locator('#beta-dialog').evaluate((d) => d.open);
  assert.equal(dialogOpenAfterEsc, false, 'Escape로 dialog가 닫혀야 함');

  // MCP 모달 열기 캡처
  await page.click('#open-mcp-dialog');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '10-mcp-dialog-1440.png'), fullPage: false });
  await page.keyboard.press('Escape');

  assert.equal(consoleErrors.length, 0, `Console errors: ${JSON.stringify(consoleErrors)}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${JSON.stringify(pageErrors)}`);

  // 3. 실제 MCP stdio JSON-RPC 핸드셰이크 + run_qa_audit 호출 검증
  const mcpPayload = await runMcpStdioCheck(`${origin}/demo/commerce`);

  console.log(JSON.stringify({
    status: 'ALL_VERIFIED',
    viewports: vpChecks,
    consoleErrors: consoleErrors.length,
    pageErrors: pageErrors.length,
    mcpSummary: mcpPayload.summary,
    mcpReportPath: mcpPayload.reportPath,
    evidenceDir: EVIDENCE_DIR
  }, null, 2));
} finally {
  await browser.close();
  server.close();
}
