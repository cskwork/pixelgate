// src/core/rules.mjs 사본입니다. 직접 고치지 말고 npm run build:site 를 실행하세요.
/**
 * 판정 규칙. 실측값을 받아 통과 / 오탐 제외 / 수정 필요 / 판정 보류로 나눕니다.
 * 브라우저, 네트워크, 파일에 접근하지 않으므로 CLI, MCP, 웹, 사이트 체험판이 같은 규칙을 씁니다.
 *
 * 판정 보류는 "근거가 부족해 사람이 봐야 하는 항목"입니다. 결함으로 올리지도, 통과로 세지도 않습니다.
 */
import { colorDistance, toHex } from './color.js';
import { describeIssue } from './plain.js';

/** 글자 크기는 다른 치수의 절반까지만 넘깁니다. */
export const TOLERANCE_PRESETS = {
  strict: { label: '엄격 (±1px, 글자 크기 ±0.5px)', px: 1, fontPx: 0.5, colorDist: 10 },
  standard: { label: '표준 권장 (±2px, 글자 크기 ±1px)', px: 2, fontPx: 1, colorDist: 18 },
  relaxed: { label: '여유 (±4px, 글자 크기 ±2px)', px: 4, fontPx: 2, colorDist: 28 }
};

export const VIEWPORT_PRESETS = {
  375: { width: 375, height: 812, label: '모바일 375px' },
  768: { width: 768, height: 1024, label: '태블릿 768px' },
  1280: { width: 1280, height: 800, label: '노트북 1280px' },
  1440: { width: 1440, height: 900, label: '데스크톱 1440px' }
};

export const TOUCH_MAX_WIDTH = 768;
const TARGET_AA = 24;
export const TARGET_COMFORTABLE = 44;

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

const CSS_NAMES = {
  fontSize: 'font-size',
  fontWeight: 'font-weight',
  backgroundColor: 'background-color',
  borderRadius: 'border-radius',
  marginTop: 'margin-top',
  paddingTop: 'padding-top'
};

const signed = (n) => `${n > 0 ? '+' : ''}${n}`;
const round1 = (n) => Math.round(n * 10) / 10;

const PASS = 'pass';
const NOISE = 'noise';
const ISSUE = 'issue';
const REVIEW = 'review';

function judgeColor(prop, expected, actual, tolerance) {
  const dist = colorDistance(expected, actual);
  if (dist === null) {
    return { verdict: REVIEW, reason: '이미지, 그라데이션, 겹친 다른 요소 또는 투명한 글자가 있어 한 가지 색으로 비교할 수 없습니다.' };
  }
  const shown = toHex(actual);
  if (dist === 0) return { verdict: PASS, actual: shown };
  if (dist <= tolerance.colorDist) {
    return {
      verdict: NOISE,
      actual: shown,
      reason: `색상 편차 Δ${round1(dist)}이 허용 범위(Δ${tolerance.colorDist}) 안입니다.`
    };
  }
  return {
    verdict: ISSUE,
    actual: shown,
    category: '토큰·스타일 불일치',
    severity: prop === 'backgroundColor' ? 'critical' : 'major',
    deltaText: `색상 편차 Δ${Math.round(dist)}`
  };
}

function judgeWordBreak(expected, measured) {
  const actual = measured.wordBreak;
  if (actual === expected) return { verdict: PASS, actual };
  if (measured.brokenWord || actual === 'break-all') {
    return {
      verdict: ISSUE,
      actual,
      category: '한글 타이포그래피',
      severity: 'major',
      brokenWord: measured.brokenWord,
      deltaText: measured.brokenWord ? `"${measured.brokenWord}"에서 줄바꿈` : '한글 어절 깨짐 위험'
    };
  }
  return { verdict: NOISE, actual, reason: '이 화면 너비에서는 어절 중간에 줄이 바뀐 곳이 없습니다.' };
}

function judgeFontWeight(expected, actual) {
  const diff = actual - expected;
  if (diff === 0) return { verdict: PASS, actual: String(actual) };
  if (Math.abs(diff) <= 100) {
    return { verdict: NOISE, actual: String(actual), reason: '한 단계(100) 차이는 글꼴의 굵기 구성 차이로 봅니다.' };
  }
  return {
    verdict: ISSUE,
    actual: String(actual),
    category: '토큰·스타일 불일치',
    severity: 'minor',
    deltaText: signed(diff)
  };
}

function judgePixels(prop, expected, actual, tolerance, interactive) {
  if (actual === null || actual === undefined) {
    return { verdict: REVIEW, reason: '간격을 잴 수 있는 자식 요소가 두 개 이상 나란히 있지 않습니다.' };
  }
  const value = round1(actual);
  const diff = round1(value - expected);
  const size = Math.abs(diff);
  const limit = prop === 'fontSize' ? tolerance.fontPx : tolerance.px;
  if (size === 0) return { verdict: PASS, actual: `${value}px` };
  if (size <= limit) {
    return { verdict: NOISE, actual: `${value}px`, reason: `${size}px 차이로 ${prop === 'fontSize' ? '글자 크기 ' : ''}허용오차 ±${limit}px 안입니다.` };
  }
  const tooSmallToTap = prop === 'height' && interactive && value < TARGET_COMFORTABLE;
  let severity = 'minor';
  if (tooSmallToTap || size >= 6) severity = 'critical';
  else if (size >= 3) severity = 'major';
  return {
    verdict: ISSUE,
    actual: `${value}px`,
    category: '치수·여백 불일치',
    severity,
    limitPx: limit,
    deltaText: `${signed(diff)}px`
  };
}

function judgeProperty(prop, expected, item, tolerance) {
  const { actual, interactive } = item;
  if (prop === 'color' || prop === 'backgroundColor') return judgeColor(prop, expected, actual[prop], tolerance);
  if (prop === 'wordBreak') return judgeWordBreak(expected, actual);
  if (prop === 'fontWeight') return judgeFontWeight(expected, actual.fontWeight);
  // 알약형 버튼은 시안 999px과 구현 24px이 똑같이 그려지므로 그려지는 값으로 맞춥니다.
  const target = prop === 'borderRadius' ? Math.min(expected, actual.halfShortSide) : expected;
  return judgePixels(prop, target, actual[prop], tolerance, interactive);
}

function fixHintFor(prop, selector, expectedText, actualText, token) {
  if (prop === 'wordBreak') {
    return `${selector}에 word-break: keep-all; overflow-wrap: break-word;를 적용해 한글 단어가 중간에 잘리지 않게 하세요.`;
  }
  const name = CSS_NAMES[prop] || prop;
  return `${selector}의 ${name} 값을 ${actualText}에서 ${expectedText}(${token})로 맞추세요.`;
}

const UNMATCHED = {
  hidden: '문구가 문서에는 있지만 지금 화면에서는 숨겨져 있습니다. 메뉴나 탭을 연 상태인지 확인해 주세요.',
  ambiguous: '같은 문구가 시안이나 화면의 여러 곳에 있어 어느 요소인지 정할 수 없습니다.',
  partial: '문구가 더 긴 글의 일부로만 있어 그 부분만 따로 잴 수 없습니다.',
  outside: '문구가 웹 컴포넌트 안에 있거나 CSS content로 그려져 자동으로 잴 수 없습니다.',
  unmapped: '시안 레이어와 짝이 되는 요소를 자동으로 찾지 못했습니다.'
};

function judgeUnmatched(item, viewport) {
  const { node, state } = item;
  const base = { nodeId: node.id, label: node.label, propertyLabel: '요소 존재 여부', property: 'presence', viewport };
  // 문구만으로 찾은 요소의 숨김 상태는 정상일 수 있습니다. 선택자를 직접 지정한 요소는 보여야 합니다.
  if (state === 'missing' || (state === 'hidden' && node.selector)) {
    return {
      issue: {
        ...base,
        category: '시안 요소 누락',
        severity: node.selector ? 'critical' : 'major',
        token: node.token,
        selector: node.selector || node.textMatch || node.id,
        expected: '화면에 표시',
        actual: state === 'hidden' ? '숨김 상태' : '화면에서 찾을 수 없음',
        deltaText: state === 'hidden' ? '숨김' : '누락',
        pin: null,
        fixHint: `시안의 "${node.label}" 요소가 구현 화면에 보이지 않습니다. 요소를 추가하거나, 문구가 바뀌었다면 시안과 구현 중 하나를 맞춰 주세요.`
      }
    };
  }
  return {
    review: {
      ...base,
      reason: `${UNMATCHED[state]} 구현 요소에 data-qa-id="${node.label}"을 붙이면 다음 검수부터 비교합니다.`
    }
  };
}

/** 시안 노드 실측 결과를 판정합니다. */
export function judgeNodes(measurements, tolerance, viewport = '1280px') {
  const issues = [];
  const filteredNoise = [];
  const passedSpecs = [];
  const undetermined = [];

  for (const item of measurements) {
    const { node } = item;
    if (item.state !== 'found') {
      const { issue, review } = judgeUnmatched(item, viewport);
      if (issue) issues.push(issue);
      else undetermined.push(review);
      continue;
    }
    for (const [prop, expected] of Object.entries(node.expected || {})) {
      const result = judgeProperty(prop, expected, item, tolerance);
      const isPx = typeof expected === 'number' && prop !== 'fontWeight';
      const common = {
        nodeId: node.id,
        label: node.label,
        selector: item.selector,
        property: prop,
        propertyLabel: PROP_LABELS[prop] || prop,
        expected: isPx ? `${expected}px` : String(expected),
        actual: result.actual,
        viewport
      };
      if (result.verdict === PASS) passedSpecs.push({ ...common, propLabel: common.propertyLabel });
      else if (result.verdict === NOISE) filteredNoise.push({ ...common, reason: result.reason });
      else if (result.verdict === REVIEW) undetermined.push({ ...common, reason: result.reason });
      else {
        issues.push({
          ...common,
          category: result.category,
          severity: result.severity,
          token: node.token,
          deltaText: result.deltaText,
          limitPx: result.limitPx,
          brokenWord: result.brokenWord,
          pin: item.rect,
          fixHint: fixHintFor(prop, item.selector, common.expected, result.actual, node.token)
        });
      }
    }
  }
  return { issues, filteredNoise, passedSpecs, undetermined };
}

/** 해상도별 실측 결과를 판정합니다. 터치 크기는 손가락으로 쓰는 768px 이하 너비에서만 봅니다. */
export function judgeViewport(width, metrics) {
  const viewport = `${width}px`;
  const label = VIEWPORT_PRESETS[width]?.label || viewport;
  const shot = `vp${width}`;
  const issues = [];

  if (metrics.overflowPx > 0) {
    const culprit = metrics.clipped[0];
    issues.push({
      category: '반응형 레이아웃 깨짐',
      severity: 'critical',
      label: `${label} 가로 스크롤 넘침`,
      token: `layout/viewport-${width}`,
      selector: culprit?.selector || 'html',
      property: 'overflow-x',
      propertyLabel: '가로 넘침',
      expected: '0px',
      actual: `+${metrics.overflowPx}px`,
      deltaText: `+${metrics.overflowPx}px 넘침`,
      viewport,
      shot,
      pin: culprit?.rect || null,
      fixHint: `${viewport} 화면에서 가로로 ${metrics.overflowPx}px 넘칩니다. ${culprit?.selector || '넘치는 요소'}의 고정 너비를 max-width: 100%로 바꾸거나 반응형 배치를 적용하세요.`
    });
  }

  if (width <= TOUCH_MAX_WIDTH) {
    for (const t of metrics.smallTargets) {
      issues.push({
        category: '접근성·터치 타깃',
        severity: t.height < TARGET_AA ? 'major' : 'minor',
        label: `터치 영역 부족 (${t.text || t.selector})`,
        elementText: t.text || t.selector,
        token: 'a11y/min-target-44',
        selector: t.selector,
        property: 'minHeight',
        propertyLabel: '터치 높이',
        expected: `>= ${TARGET_COMFORTABLE}px`,
        actual: `${t.height}px`,
        deltaText: `${TARGET_COMFORTABLE - t.height}px 부족`,
        viewport,
        shot,
        pin: t.rect,
        fixHint: t.height < TARGET_AA
          ? `${t.selector} 높이가 ${t.height}px로 WCAG 2.2 AA 최소 크기 ${TARGET_AA}px보다 작습니다. ${TARGET_COMFORTABLE}px 이상을 권장합니다.`
          : `${t.selector} 높이가 ${t.height}px입니다. 손가락으로 누르기 쉽도록 ${TARGET_COMFORTABLE}px 이상으로 키우세요.`
      });
    }
  }

  for (const b of metrics.badHangulWrap) {
    if (b.wordBreak === 'keep-all') continue;
    issues.push({
      category: '한글 타이포그래피',
      severity: b.wordBreak === 'break-all' ? 'major' : 'minor',
      label: `한글 단어 중간 줄바꿈 (${b.text})`,
      elementText: b.text,
      brokenWord: b.brokenWord,
      token: 'typo/keep-all',
      selector: b.selector,
      property: 'wordBreak',
      propertyLabel: PROP_LABELS.wordBreak,
      expected: 'keep-all',
      actual: b.wordBreak,
      deltaText: `"${b.brokenWord}"에서 줄바꿈`,
      viewport,
      shot,
      pin: b.rect,
      fixHint: fixHintFor('wordBreak', b.selector)
    });
  }
  return issues;
}

const SEVERITY_RANK = { critical: 0, major: 1, minor: 2 };

/**
 * 같은 요소의 같은 문제를 가장 심한 실측값 하나로 묶고 심각도순으로 번호를 붙입니다.
 * viewports에는 그 문제가 나온 너비를 모두 남깁니다. 재검수는 이 너비를 모두 다시 재야 해결로 봅니다.
 * brokenViewports는 그 가운데 단어가 실제로 끊긴 너비입니다.
 * 시안 높이 결함이 같은 요소의 가장 작은 터치 크기까지 이미 말해 주면 터치 크기 결함을 따로 올리지 않습니다.
 */
export function mergeIssues(issues) {
  const merged = new Map();
  const px = (issue) => Number.parseFloat(issue.actual);
  const saidByHeight = (selector) => {
    const same = issues.filter((i) => i.selector === selector);
    const smallest = Math.min(...same.filter((i) => i.property === 'minHeight').map(px));
    // 터치 크기는 정수로 반올림해 두므로 0.5px까지는 같은 값입니다.
    return same.some((i) => i.property === 'height' && px(i) < TARGET_COMFORTABLE && px(i) <= smallest + 0.5);
  };
  for (const [i, issue] of issues.entries()) {
    if (issue.property === 'minHeight' && saidByHeight(issue.selector)) continue;
    const onePerElement = ['minHeight', 'wordBreak'].includes(issue.property);
    const key = onePerElement ? `${issue.property}|${issue.selector}` : i;
    const same = merged.get(key);
    const worst = same && SEVERITY_RANK[same.severity] <= SEVERITY_RANK[issue.severity] ? same : issue;
    // 시안 너비에서는 자르는 설정만 있고 다른 너비에서 실제로 끊겼다면, 끊긴 단어와 너비, 그 너비의 그림을 근거로 남깁니다.
    const broken = [worst, same, issue].find((x) => x?.brokenWord);
    const evidence = broken && broken !== worst ? { brokenWord: broken.brokenWord, brokenAt: broken.brokenAt || broken.viewport, shot: broken.shot, pin: broken.pin } : {};
    const brokenViewports = [...new Set([...(same?.brokenViewports || []), ...(issue.brokenWord ? [issue.viewport] : [])])];
    merged.set(key, {
      ...worst,
      ...evidence,
      ...(brokenViewports.length > 0 && { brokenViewports }),
      viewports: [...new Set([...(same?.viewports || []), issue.viewport])]
    });
  }
  return [...merged.values()]
    .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity])
    .map((issue, i) => ({ ...issue, index: i + 1, plain: describeIssue(issue) }));
}

/**
 * 전체 판정.
 * - fail: 고칠 결함이 있음
 * - review: 결함은 없지만 판정을 보류한 항목이 있거나, 시안·요구사항 중 실제로 비교한 것이 없음
 * - pass: 비교한 항목이 모두 통과
 */
export function summarize({ issues, filteredNoise, passedSpecs, undetermined, behaviorResults, viewportCount }) {
  const behaviorPassedCount = behaviorResults.filter((b) => b.status === 'passed').length;
  const comparedCount = passedSpecs.length + filteredNoise.length + behaviorPassedCount;
  const overflowFailures = issues.filter((i) => i.property === 'overflow-x').length;
  const passed = comparedCount + viewportCount - overflowFailures;
  const total = passed + issues.length;

  let verdict = 'pass';
  if (issues.length > 0) verdict = 'fail';
  else if (undetermined.length > 0 || comparedCount === 0) verdict = 'review';

  return {
    verdict,
    passedCount: passed,
    checkedCount: total,
    passRate: total > 0 ? Math.floor((passed / total) * 100) : 0,
    totalIssues: issues.length,
    criticalCount: issues.filter((i) => i.severity === 'critical').length,
    majorCount: issues.filter((i) => i.severity === 'major').length,
    minorCount: issues.filter((i) => i.severity === 'minor').length,
    filteredNoiseCount: filteredNoise.length,
    passedSpecCount: passedSpecs.length,
    undeterminedCount: undetermined.length,
    behaviorPassedCount,
    behaviorTotalCount: behaviorResults.length
  };
}
