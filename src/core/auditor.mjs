/**
 * 3중 검수의 실행 순서를 맡습니다. 화면을 열고 실측하는 일만 하고, 판정은 rules.mjs에 맡깁니다.
 */
import { chromium } from 'playwright';
import { runBehaviorSteps } from './behavior.mjs';
import { loadDesignSpec } from './figma.mjs';
import { createProbe } from './probe.mjs';
import { generateAiFixPrompt } from './promptGen.mjs';
import { parseRequirements } from './requirements.mjs';
import { judgeNodes, judgeViewport, mergeIssues, summarize, TOLERANCE_PRESETS, VIEWPORT_PRESETS } from './rules.mjs';

export { TOLERANCE_PRESETS, VIEWPORT_PRESETS };

const DEFAULT_VIEWPORT = { width: 1280, height: 800 };
const MAX_SHOT_HEIGHT = 4000;
const LOAD_TIMEOUT_MS = 25000;

const inPage = (page, call) => page.evaluate(`(${createProbe})(window).${call}`);

/** 늦게 뜨는 글꼴, 스크롤에 반응하는 요소, 진행 중인 애니메이션이 실측값을 흔들지 않게 합니다. */
async function settle(page) {
  await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const step = Math.max(200, window.innerHeight);
    for (let y = 0; y < Math.min(document.documentElement.scrollHeight, step * 15); y += step) {
      window.scrollTo(0, y);
      await wait(30);
    }
    window.scrollTo(0, 0);
    await Promise.race([document.fonts.ready, wait(3000)]);
    await wait(60);
    for (const animation of document.getAnimations()) {
      try { animation.finish(); } catch { animation.cancel(); }
    }
  });
}

function explainLoadFailure(err, url) {
  const text = err.message;
  if (/ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET/.test(text)) {
    return `${url}에 연결할 수 없습니다. 개발 서버가 실행 중인지, 포트 번호가 맞는지 확인해 주세요.`;
  }
  if (/ERR_NAME_NOT_RESOLVED/.test(text)) return `${url} 주소를 찾을 수 없습니다. 도메인을 확인해 주세요.`;
  if (/ERR_CERT/.test(text)) return `${url}의 인증서를 신뢰할 수 없습니다. 유효한 인증서나 http 주소를 사용해 주세요.`;
  if (/Timeout/.test(text)) return `${url} 화면이 ${LOAD_TIMEOUT_MS / 1000}초 안에 열리지 않았습니다. 서버 상태를 확인해 주세요.`;
  if (/ERR_UNSAFE_PORT/.test(text)) return `${url}은 브라우저가 접속을 막는 포트입니다. 3000이나 8080 같은 다른 포트로 서버를 실행해 주세요.`;
  const code = text.match(/ERR_[A-Z_]+/)?.[0];
  return `${url} 화면을 열지 못했습니다. 브라우저에서 주소가 열리는지 확인해 주세요.${code ? ` (오류 코드 ${code})` : ''}`;
}

async function openTarget(page, url) {
  let response;
  try {
    response = await page.goto(url, { waitUntil: 'load', timeout: LOAD_TIMEOUT_MS });
  } catch (err) {
    if (page.isClosed()) throw err;
    throw new Error(explainLoadFailure(err, url), { cause: err });
  }
  if (response && response.status() >= 400) {
    throw new Error(`${url}이 HTTP ${response.status()} 오류를 돌려주었습니다. 오류 화면은 검수하지 않습니다. 주소와 로그인 상태를 확인해 주세요.`);
  }
  // 폴링이나 스트리밍을 쓰는 화면은 네트워크가 끝까지 조용해지지 않으므로 잠깐만 기다립니다.
  await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
  await settle(page);
}

async function capture(page, viewport, { full = false } = {}) {
  const contentHeight = full ? await page.evaluate(() => document.documentElement.scrollHeight) : viewport.height;
  const height = Math.min(MAX_SHOT_HEIGHT, Math.max(viewport.height, contentHeight));
  const buffer = await page.screenshot({
    type: 'png',
    fullPage: full,
    clip: { x: 0, y: 0, width: viewport.width, height },
    scale: height > viewport.height ? 'css' : 'device'
  });
  return { dataUrl: `data:image/png;base64,${buffer.toString('base64')}`, width: viewport.width, height };
}

async function launchBrowser() {
  try {
    return await chromium.launch({ headless: true });
  } catch (err) {
    if (/Executable doesn't exist/.test(err.message)) {
      throw new Error('검수용 Chromium이 설치되어 있지 않습니다. pixelgate 폴더에서 npx playwright install chromium 을 한 번 실행해 주세요.', { cause: err });
    }
    throw err;
  }
}

function behaviorFindings(results, viewport) {
  const issues = results.filter((r) => r.status === 'failed').map((b) => ({
    category: '요구사항·동작 불일치',
    severity: 'critical',
    label: b.raw,
    requirement: b.raw,
    token: 'behavior/spec',
    selector: b.triggerText || b.targetText || 'page',
    property: b.type,
    propertyLabel: '인터랙션 동작',
    expected: b.expectText || b.targetText,
    actual: b.observed,
    deltaText: '동작 실패',
    viewport,
    pin: null,
    fixHint: '요구사항대로 동작하도록 이벤트 처리와 상태 안내 문구를 구현하세요.'
  }));
  const undetermined = results.filter((r) => r.status === 'inconclusive').map((b) => ({
    label: b.raw, property: b.type, propertyLabel: '인터랙션 동작', reason: b.observed, viewport
  }));
  return { issues, undetermined };
}

function normalizeViewports(viewports) {
  const widths = (Array.isArray(viewports) ? viewports : []).map(Number);
  if (!widths.every((v) => Object.hasOwn(VIEWPORT_PRESETS, v))) {
    throw new Error(`검사 해상도는 ${Object.keys(VIEWPORT_PRESETS).join(', ')} 가운데에서 골라 주세요.`);
  }
  return widths.length > 0 ? [...new Set(widths)].sort((a, b) => a - b) : [1280];
}

/** 한도를 넘어 비교하지 못한 시안 항목이 있으면 전체를 통과로 볼 수 없으므로 보류로 남깁니다. */
function skippedFinding({ skippedCount, nodes }, viewport) {
  if (skippedCount === 0) return [];
  return [{
    label: `비교하지 않은 시안 항목 ${skippedCount}개`,
    property: 'coverage',
    propertyLabel: '비교 범위',
    reason: `한 번에 비교할 수 있는 ${nodes.length}개를 넘었습니다. 더 작은 프레임의 링크로 나눠 검수해 주세요.`,
    viewport
  }];
}

export async function runTripleAudit({
  figmaUrl,
  figmaToken = '',
  targetUrl,
  requirementsText = '',
  tolerancePreset = 'standard',
  viewports = [375, 768, 1280, 1440],
  signal,
  onProgress = () => {}
}) {
  const url = String(targetUrl || '').trim();
  if (!/^https?:\/\//.test(url) || !URL.canParse(url)) {
    throw new Error('검수할 대상 화면 URL(http:// 또는 https://)을 정확히 입력해 주세요.');
  }

  const startedAt = Date.now();
  const presetId = Object.hasOwn(TOLERANCE_PRESETS, tolerancePreset) ? tolerancePreset : 'standard';
  const tolerance = TOLERANCE_PRESETS[presetId];
  const widths = normalizeViewports(viewports);

  onProgress({ stage: 'spec', message: '시안의 치수와 색상을 읽고 있습니다.' });
  const spec = await loadDesignSpec({ figmaUrl, figmaToken, signal });
  const steps = parseRequirements(requirementsText, spec.figmaComments);
  const primary = spec.viewport || DEFAULT_VIEWPORT;
  const primaryLabel = `${primary.width}px`;

  signal?.throwIfAborted();
  const browser = await launchBrowser();
  const closeOnAbort = () => { browser.close().catch(() => {}); };
  signal?.addEventListener('abort', closeOnAbort, { once: true });

  try {
    signal?.throwIfAborted();
    const context = await browser.newContext({ viewport: primary, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
    page.on('pageerror', (err) => consoleErrors.push(err.message));
    const reload = () => openTarget(page, url);

    onProgress({ stage: 'measure', message: `화면을 열어 시안 항목 ${spec.nodes.length}개를 실측하고 있습니다.` });
    await reload();
    const nodeResult = judgeNodes(await inPage(page, `measureNodes(${JSON.stringify(spec.nodes)})`), tolerance, primaryLabel);
    const primaryShot = await capture(page, primary, { full: true });

    const behaviorResults = await runBehaviorSteps(page, steps, {
      reload,
      onStep: (n, total) => onProgress({ stage: 'behavior', message: `요구사항 ${total}건 중 ${n}번째를 실행하고 있습니다.` })
    });
    const behavior = behaviorFindings(behaviorResults, primaryLabel);

    await reload();
    const viewportAudits = [];
    const viewportIssues = [];
    for (const width of widths) {
      const preset = VIEWPORT_PRESETS[width];
      onProgress({ stage: 'viewport', message: `${preset.label} 화면을 확인하고 있습니다.` });
      await page.setViewportSize({ width: preset.width, height: preset.height });
      await page.waitForTimeout(120);
      const metrics = await inPage(page, 'measureViewport()');
      const shot = await capture(page, preset);
      viewportIssues.push(...judgeViewport(width, metrics));
      viewportAudits.push({ width, height: preset.height, label: preset.label, screenshotDataUrl: shot.dataUrl, ...metrics });
    }

    const issues = mergeIssues([...nodeResult.issues, ...behavior.issues, ...viewportIssues]);
    const undetermined = [...skippedFinding(spec, primaryLabel), ...nodeResult.undetermined, ...behavior.undetermined];
    const { filteredNoise, passedSpecs } = nodeResult;

    const audit = {
      meta: {
        tool: '픽셀게이트 (PixelGate) v0.1',
        auditedAt: new Date().toISOString(),
        specName: spec.name,
        specMode: spec.mode,
        figmaUrl: spec.sourceUrl,
        targetUrl: url,
        tolerancePreset: presetId,
        toleranceLabel: tolerance.label,
        viewports: widths,
        referenceWidth: spec.referenceImageDataUrl ? spec.referenceWidth : null,
        primaryShot: { width: primaryShot.width, height: primaryShot.height },
        notices: spec.notices
      },
      summary: {
        ...summarize({ issues, filteredNoise, passedSpecs, undetermined, behaviorResults, viewportCount: widths.length }),
        consoleErrorCount: consoleErrors.length,
        durationMs: Date.now() - startedAt
      },
      referenceImageDataUrl: spec.referenceImageDataUrl,
      primaryShotDataUrl: primaryShot.dataUrl,
      issues,
      filteredNoise,
      passedSpecs,
      undetermined,
      behaviorResults,
      viewportAudits,
      consoleErrors
    };
    audit.aiFixPrompt = generateAiFixPrompt(audit);
    return audit;
  } catch (err) {
    if (signal?.aborted) throw new Error('검수를 취소했습니다.', { cause: err });
    throw err;
  } finally {
    signal?.removeEventListener('abort', closeOnAbort);
    await browser.close().catch(() => {});
  }
}
