import { chromium } from 'playwright';
import { loadDesignSpec } from './figma.mjs';
import { parseRequirements } from './requirements.mjs';
import { generateAiFixPrompt } from './promptGen.mjs';

export const TOLERANCE_PRESETS = {
  strict: { label: '엄격 (±1px)', px: 1, fontPx: 0.5, colorDist: 10 },
  standard: { label: '표준 권장 (±2px)', px: 2, fontPx: 1, colorDist: 18 },
  relaxed: { label: '여유 (±4px)', px: 4, fontPx: 2, colorDist: 28 }
};

export const VIEWPORT_PRESETS = {
  375: { width: 375, height: 812, label: '모바일 375px' },
  768: { width: 768, height: 1024, label: '태블릿 768px' },
  1280: { width: 1280, height: 800, label: '노트북 1280px' },
  1440: { width: 1440, height: 900, label: '데스크톱 1440px' }
};

function parseRgb(cssColor) {
  if (!cssColor) return null;
  if (cssColor.startsWith('#')) {
    const hex = cssColor.slice(1);
    if (hex.length === 6) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16)
      ];
    }
  }
  const m = cssColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function rgbToHex(cssColor) {
  const rgb = parseRgb(cssColor);
  if (!rgb) return cssColor || 'unknown';
  return '#' + rgb.map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function colorDistance(c1, c2) {
  const a = parseRgb(c1);
  const b = parseRgb(c2);
  if (!a || !b) return 999;
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

const PROP_LABELS = {
  fontSize: '글자 크기',
  fontWeight: '글자 굵기',
  color: '글자 색상',
  backgroundColor: '배경 색상',
  height: '높이',
  borderRadius: '모서리 둥글기',
  gap: '요소 간격',
  marginTop: '상단 여백',
  paddingTop: '내부 상단 여백',
  wordBreak: '한글 줄바꿈'
};

async function measureSpecNodes(page, nodes, tolerance) {
  const issues = [];
  const filteredNoise = [];
  const passedSpecs = [];

  const rawMeasurements = await page.evaluate((specNodes) => {
    return specNodes.map((node) => {
      let el = null;
      if (node.selector) {
        el = document.querySelector(node.selector);
      }
      if (!el && node.textMatch) {
        const all = Array.from(document.querySelectorAll('h1,h2,h3,p,button,a,span,div'));
        el = all.find((cand) => (cand.textContent || '').trim() === node.textMatch) ||
             all.find((cand) => (cand.textContent || '').trim().includes(node.textMatch.slice(0, 12)));
      }
      if (!el) {
        return { node, found: false };
      }
      const cs = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const selectorHint = node.selector ||
        (el.id ? `#${el.id}` : el.getAttribute('data-qa-id') ? `[data-qa-id="${el.getAttribute('data-qa-id')}"]` : el.tagName.toLowerCase());

      return {
        node,
        found: true,
        selectorHint,
        rect: {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        },
        actual: {
          fontSize: parseFloat(cs.fontSize),
          fontWeight: parseInt(cs.fontWeight, 10) || 400,
          color: cs.color,
          backgroundColor: cs.backgroundColor,
          height: rect.height,
          borderRadius: parseFloat(cs.borderRadius) || 0,
          gap: parseFloat(cs.columnGap || cs.gap) || 0,
          marginTop: parseFloat(cs.marginTop) || 0,
          paddingTop: parseFloat(cs.paddingTop) || 0,
          wordBreak: cs.wordBreak
        }
      };
    });
  }, nodes);

  for (const item of rawMeasurements) {
    const { node, found, actual, rect, selectorHint } = item;
    if (!found) {
      issues.push({
        category: '시안 요소 누락',
        severity: 'critical',
        label: node.label,
        token: node.token,
        selector: node.selector || node.textMatch || node.id,
        property: 'presence',
        propertyLabel: '요소 존재 여부',
        expected: '화면에 표시',
        actual: 'DOM에서 찾을 수 없음',
        deltaText: '누락',
        viewport: '1280px',
        pin: null,
        fixHint: `피그마 시안의 "${node.label}" 요소가 구현 화면에 없습니다. 해당 컴포넌트를 추가해 주세요.`
      });
      continue;
    }

    for (const [prop, expVal] of Object.entries(node.expected || {})) {
      const actVal = actual[prop];
      const propLabel = PROP_LABELS[prop] || prop;

      if (prop === 'color' || prop === 'backgroundColor') {
        const dist = colorDistance(expVal, actVal);
        const actHex = rgbToHex(actVal);
        if (dist === 0) {
          passedSpecs.push({ label: node.label, propLabel, expected: expVal, actual: actHex });
        } else if (dist <= tolerance.colorDist) {
          filteredNoise.push({
            label: node.label,
            selector: selectorHint,
            propertyLabel: propLabel,
            expected: expVal,
            actual: actHex,
            reason: `허용 색상 편차(Δ${Math.round(dist)} <= ${tolerance.colorDist}) 이내 미세 차이로 오탐 제외`
          });
        } else {
          issues.push({
            category: '토큰·스타일 불일치',
            severity: prop === 'backgroundColor' ? 'critical' : 'major',
            label: node.label,
            token: node.token,
            selector: selectorHint,
            property: prop,
            propertyLabel: propLabel,
            expected: expVal,
            actual: actHex,
            deltaText: `색상 편차 Δ${Math.round(dist)}`,
            viewport: '1280px',
            pin: rect,
            fixHint: `${selectorHint}의 ${prop}을 ${actHex}에서 피그마 토큰 ${node.token}(${expVal})으로 변경하세요.`
          });
        }
        continue;
      }

      if (prop === 'wordBreak') {
        if (actVal === expVal) {
          passedSpecs.push({ label: node.label, propLabel, expected: expVal, actual: actVal });
        } else {
          issues.push({
            category: '한글 타이포그래피',
            severity: 'major',
            label: node.label,
            token: node.token,
            selector: selectorHint,
            property: prop,
            propertyLabel: propLabel,
            expected: expVal,
            actual: actVal,
            deltaText: '한글 어절 깨짐 위험',
            viewport: '1280px',
            pin: rect,
            fixHint: `${selectorHint}에 word-break: keep-all; overflow-wrap: break-word;를 적용해 한글 단어가 중간에 잘리지 않게 하세요.`
          });
        }
        continue;
      }

      if (prop === 'fontWeight') {
        const diff = Math.abs(actVal - expVal);
        if (diff === 0) {
          passedSpecs.push({ label: node.label, propLabel, expected: String(expVal), actual: String(actVal) });
        } else if (diff <= 100) {
          filteredNoise.push({
            label: node.label,
            selector: selectorHint,
            propertyLabel: propLabel,
            expected: String(expVal),
            actual: String(actVal),
            reason: '1단계 미세 굵기 차이(폰트 가중치 매핑 오차)로 오탐 제외'
          });
        } else {
          issues.push({
            category: '토큰·스타일 불일치',
            severity: 'minor',
            label: node.label,
            token: node.token,
            selector: selectorHint,
            property: prop,
            propertyLabel: propLabel,
            expected: String(expVal),
            actual: String(actVal),
            deltaText: `${actVal - expVal > 0 ? '+' : ''}${actVal - expVal}`,
            viewport: '1280px',
            pin: rect,
            fixHint: `${selectorHint}의 font-weight를 ${expVal}로 맞추세요.`
          });
        }
        continue;
      }

      // Numeric pixel properties
      const numAct = Math.round(actVal * 10) / 10;
      const diff = Math.round(Math.abs(numAct - expVal) * 10) / 10;
      const limit = prop === 'fontSize' ? tolerance.fontPx : tolerance.px;

      if (diff === 0) {
        passedSpecs.push({ label: node.label, propLabel, expected: `${expVal}px`, actual: `${numAct}px` });
      } else if (diff <= limit) {
        filteredNoise.push({
          label: node.label,
          selector: selectorHint,
          propertyLabel: propLabel,
          expected: `${expVal}px`,
          actual: `${numAct}px`,
          reason: `±${limit}px 허용오차 이내(${diff}px 차이)로 1px 오탐 자동 제외`
        });
      } else {
        const severity = (prop === 'height' && numAct < 44) || diff >= 6 ? 'critical' : diff >= 3 ? 'major' : 'minor';
        issues.push({
          category: '치수·여백 불일치',
          severity,
          label: node.label,
          token: node.token,
          selector: selectorHint,
          property: prop,
          propertyLabel: propLabel,
          expected: `${expVal}px`,
          actual: `${numAct}px`,
          deltaText: `${numAct - expVal > 0 ? '+' : ''}${Math.round((numAct - expVal) * 10) / 10}px`,
          viewport: '1280px',
          pin: rect,
          fixHint: `${selectorHint}의 ${prop}을 ${numAct}px에서 ${expVal}px(${node.token})로 보정하세요.`
        });
      }
    }
  }

  return { issues, filteredNoise, passedSpecs };
}

async function auditViewport(page, width, height, label) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(120);

  const metrics = await page.evaluate(() => {
    const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
    const clipped = [];
    const smallTargets = [];
    const smallFonts = [];
    const badHangulWrap = [];

    const elements = Array.from(document.querySelectorAll('h1,h2,h3,p,button,a,input,label,span,div'));
    for (const el of elements) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;

      const tag = el.tagName.toLowerCase();
      const selectorHint = el.getAttribute('data-qa-id')
        ? `[data-qa-id="${el.getAttribute('data-qa-id')}"]`
        : el.id ? `#${el.id}` : tag;
      const text = (el.textContent || '').trim().slice(0, 24);

      if (['button', 'a', 'input'].includes(tag) && rect.height < 44 && rect.height > 12) {
        smallTargets.push({ selector: selectorHint, text, height: Math.round(rect.height), rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) } });
      }

      if (['h1', 'h2', 'h3', 'p', 'button', 'label'].includes(tag) && text.length > 0) {
        const fs = parseFloat(cs.fontSize);
        if (fs > 0 && fs < 14) {
          smallFonts.push({ selector: selectorHint, text, fontSize: Math.round(fs * 10) / 10 });
        }
        if (/[가-힣]{3,}/.test(text) && cs.wordBreak === 'break-all') {
          badHangulWrap.push({ selector: selectorHint, text, wordBreak: cs.wordBreak });
        }
      }

      if (rect.right > window.innerWidth + 2 && el.children.length === 0) {
        clipped.push({ selector: selectorHint, text, right: Math.round(rect.right), viewportWidth: window.innerWidth });
      }
    }

    return {
      overflowPx,
      clipped: clipped.slice(0, 5),
      smallTargets: smallTargets.slice(0, 6),
      smallFonts: smallFonts.slice(0, 5),
      badHangulWrap: badHangulWrap.slice(0, 5)
    };
  });

  const shotBuf = await page.screenshot({ fullPage: false, type: 'png' });
  return {
    width,
    height,
    label,
    screenshotDataUrl: `data:image/png;base64,${shotBuf.toString('base64')}`,
    ...metrics
  };
}

async function runBehaviorSteps(page, steps) {
  const results = [];
  for (const step of steps) {
    const entry = { ...step, passed: false, observed: '', screenshotDataUrl: null };
    try {
      if (step.type === 'visible') {
        const loc = page.getByText(step.targetText, { exact: false }).first();
        const visible = await loc.isVisible({ timeout: 2500 }).catch(() => false);
        entry.passed = visible;
        entry.observed = visible ? `"${step.targetText}" 요소 화면 노출 확인` : `"${step.targetText}" 요소를 화면에서 찾지 못함`;
      } else if (step.type === 'click_expect') {
        const btn = page.getByRole('button', { name: step.triggerText }).first()
          .or(page.getByText(step.triggerText, { exact: false }).first());
        await btn.first().click({ timeout: 3000 });
        await page.waitForTimeout(200);
        const expectLoc = page.getByText(step.expectText, { exact: false }).first();
        const ok = await expectLoc.isVisible({ timeout: 2500 }).catch(() => false);
        entry.passed = ok;
        entry.observed = ok
          ? `"${step.triggerText}" 클릭 후 "${step.expectText}" 표시 확인`
          : `"${step.triggerText}" 클릭했으나 기대 문구("${step.expectText}")가 나타나지 않음`;
        // 열린 모달/다이얼로그가 있으면 닫아서 다음 테스트 간섭 방지
        const closeBtn = page.locator('dialog[open] button:has-text("닫기"), [role="dialog"] button:has-text("닫기")').first();
        if (await closeBtn.isVisible({ timeout: 200 }).catch(() => false)) {
          await closeBtn.click().catch(() => {});
        }
      } else if (step.type === 'input_submit') {
        const input = page.getByLabel(step.fieldLabel, { exact: false }).first()
          .or(page.locator(`input[name*="${step.fieldLabel}"], input[aria-label*="${step.fieldLabel}"], input[type="number"]`).first());
        await input.first().fill(step.value, { timeout: 2500 });
        const btn = page.getByRole('button', { name: step.triggerText }).first()
          .or(page.getByText(step.triggerText, { exact: false }).first());
        await btn.first().click({ timeout: 2500 });
        await page.waitForTimeout(200);
        const expectLoc = page.getByText(step.expectText, { exact: false }).first();
        const ok = await expectLoc.isVisible({ timeout: 2500 }).catch(() => false);
        entry.passed = ok;
        entry.observed = ok
          ? `"${step.fieldLabel}=${step.value}" 입력 후 "${step.expectText}" 확인`
          : `"${step.fieldLabel}=${step.value}" 제출 시 기대 오류/안내("${step.expectText}")가 표시되지 않음`;
      }
    } catch (err) {
      entry.passed = false;
      entry.observed = `실행 오류: ${err.message.split('\n')[0]}`;
    }
    results.push(entry);
  }
  return results;
}

export async function runTripleAudit({
  figmaUrl,
  figmaToken = '',
  targetUrl,
  requirementsText = '',
  tolerancePreset = 'standard',
  viewports = [375, 768, 1280, 1440]
}) {
  if (!targetUrl || !/^https?:\/\//.test(targetUrl.trim())) {
    throw new Error('검수할 대상 화면 URL(http:// 또는 https://)을 정확히 입력해 주세요.');
  }

  const startedAt = Date.now();
  const tolerance = TOLERANCE_PRESETS[tolerancePreset] || TOLERANCE_PRESETS.standard;
  const spec = await loadDesignSpec({ figmaUrl, figmaToken });
  const reqSteps = parseRequirements(requirementsText, spec.figmaComments || []);

  const normalizedViewports = (Array.isArray(viewports) && viewports.length > 0 ? viewports : [1280])
    .map((v) => Number(v))
    .filter((v) => VIEWPORT_PRESETS[v]);
  if (normalizedViewports.length === 0) normalizedViewports.push(1280);

  const browser = await chromium.launch({ headless: true });
  const consoleErrors = [];
  const pageErrors = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(targetUrl.trim(), { waitUntil: 'networkidle', timeout: 25000 });
    await page.waitForTimeout(200);

    // 1. 데스크톱 1280px 기준 시안-실측 토큰/치수 대조 + 기준 캡처
    const primaryShotBuf = await page.screenshot({ fullPage: false, type: 'png' });
    const primaryShotDataUrl = `data:image/png;base64,${primaryShotBuf.toString('base64')}`;
    const { issues, filteredNoise, passedSpecs } = await measureSpecNodes(page, spec.nodes || [], tolerance);

    // 2. 요구사항·인터랙션 스모크 검수
    const behaviorResults = await runBehaviorSteps(page, reqSteps);
    for (const b of behaviorResults) {
      if (!b.passed) {
        issues.push({
          category: '요구사항·동작 불일치',
          severity: 'critical',
          label: b.raw,
          token: 'behavior/spec',
          selector: b.triggerText || b.targetText || 'page',
          property: b.type,
          propertyLabel: '인터랙션 동작',
          expected: b.expectText || b.targetText || '정상 동작',
          actual: b.observed,
          deltaText: '동작 실패',
          viewport: '1280px',
          pin: null,
          fixHint: `요구사항 "${b.raw}"이 충족되지 않았습니다. (${b.observed}) 해당 이벤트 핸들러 및 상태 안내 문구를 구현하세요.`
        });
      }
    }

    // 3. 멀티 해상도 반응형·한글 줄바꿈·터치 타깃 검수
    await page.goto(targetUrl.trim(), { waitUntil: 'networkidle', timeout: 25000 });
    const viewportAudits = [];
    for (const vw of normalizedViewports) {
      const vp = VIEWPORT_PRESETS[vw];
      const vResult = await auditViewport(page, vp.width, vp.height, vp.label);
      viewportAudits.push(vResult);

      if (vResult.overflowPx > 0) {
        issues.push({
          category: '반응형 레이아웃 깨짐',
          severity: 'critical',
          label: `${vp.label} 가로 스크롤 넘침`,
          token: `layout/viewport-${vw}`,
          selector: vResult.clipped[0]?.selector || 'documentElement',
          property: 'overflow-x',
          propertyLabel: '가로 넘침',
          expected: '0px',
          actual: `+${vResult.overflowPx}px`,
          deltaText: `+${vResult.overflowPx}px 넘침`,
          viewport: `${vw}px`,
          pin: null,
          fixHint: `${vw}px 화면에서 가로로 ${vResult.overflowPx}px 넘칩니다. 고정 width 대신 max-width: 100% 또는 반응형 그리드를 적용하세요.`
        });
      }

      for (const t of vResult.smallTargets) {
        const dup = issues.some((i) => i.selector === t.selector && i.property === 'height');
        if (!dup && vw === normalizedViewports[0]) {
          issues.push({
            category: '접근성·터치 타깃',
            severity: 'major',
            label: `터치 영역 부족 (${t.text || t.selector})`,
            token: 'a11y/min-target-44',
            selector: t.selector,
            property: 'minHeight',
            propertyLabel: '버튼 높이',
            expected: '>= 44px',
            actual: `${t.height}px`,
            deltaText: `${t.height - 44}px 부족`,
            viewport: `${vw}px`,
            pin: vw === 1280 ? t.rect : null,
            fixHint: `${t.selector} 높이가 ${t.height}px입니다. KRDS/WCAG 기준 최소 44px 이상으로 조정하세요.`
          });
        }
      }
    }

    // 심각도 정렬 및 핀 번호 부여
    const sevRank = { critical: 0, major: 1, minor: 2 };
    issues.sort((a, b) => (sevRank[a.severity] ?? 9) - (sevRank[b.severity] ?? 9));
    issues.forEach((issue, idx) => {
      issue.index = idx + 1;
    });

    const totalChecks = passedSpecs.length + behaviorResults.length + normalizedViewports.length + issues.length;
    const failedCount = issues.length;
    const passRate = totalChecks > 0 ? Math.max(0, Math.round(((totalChecks - failedCount) / totalChecks) * 100)) : 100;

    const summary = {
      passRate,
      totalIssues: issues.length,
      criticalCount: issues.filter((i) => i.severity === 'critical').length,
      majorCount: issues.filter((i) => i.severity === 'major').length,
      minorCount: issues.filter((i) => i.severity === 'minor').length,
      filteredNoiseCount: filteredNoise.length,
      passedSpecCount: passedSpecs.length,
      behaviorPassedCount: behaviorResults.filter((b) => b.passed).length,
      behaviorTotalCount: behaviorResults.length,
      consoleErrorCount: consoleErrors.length + pageErrors.length,
      durationMs: Date.now() - startedAt
    };

    const auditResult = {
      meta: {
        tool: '픽셀게이트 (PixelGate) MVP v0.1',
        auditedAt: new Date().toISOString(),
        specName: spec.name,
        specMode: spec.mode,
        figmaUrl: spec.sourceUrl,
        targetUrl: targetUrl.trim(),
        tolerancePreset,
        toleranceLabel: tolerance.label,
        viewports: normalizedViewports
      },
      summary,
      referenceImageDataUrl: spec.referenceImageDataUrl,
      primaryShotDataUrl,
      issues,
      filteredNoise,
      passedSpecs,
      behaviorResults,
      viewportAudits,
      consoleErrors: [...consoleErrors, ...pageErrors]
    };

    auditResult.aiFixPrompt = generateAiFixPrompt(auditResult);
    return auditResult;
  } finally {
    await browser.close();
  }
}
