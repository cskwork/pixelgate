/**
 * DESIGN.md (§1–§6) 기준을 준수하는 단일 HTML + PDF 인쇄용 한글 검수 리포트 생성기.
 */

import { SEVERITIES } from './plain.mjs';
import { TOUCH_MAX_WIDTH } from './rules.mjs';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const VERDICT = {
  fail: { title: (s) => `고칠 결함이 ${s.totalIssues}건 있습니다`, cls: 'v-fail', empty: '' },
  review: { title: () => '사람의 확인이 필요합니다', cls: 'v-review', empty: '수정할 결함은 찾지 못했습니다. 다만 판정을 보류한 항목이 있거나 비교한 항목이 없어 통과로 처리하지 않았습니다.' },
  pass: { title: () => '비교한 항목이 모두 통과했습니다', cls: 'v-pass', empty: '비교한 항목에서 불일치를 찾지 못했습니다.' }
};

const STATUS = {
  passed: { label: '통과', cls: 'st-pass' },
  failed: { label: '실패', cls: 'st-fail' },
  inconclusive: { label: '보류', cls: 'st-review' }
};

/**
 * 캡처 크기 기준 %로 상자와 번호를 놓습니다. 캡처 밖에 있는 요소에는 찍지 않습니다.
 * 번호는 글자를 가리지 않게 상자 왼쪽 바깥에 두고, 자리가 없으면 캡처 왼쪽 끝에 붙입니다.
 */
function renderPins(issues, width, height) {
  const spots = new Map();
  for (const issue of issues) {
    const { pin } = issue;
    if (!pin || pin.width <= 0 || pin.height <= 0 || pin.x >= width || pin.y >= height) continue;
    const key = `${pin.x}:${pin.y}`;
    spots.set(key, [...(spots.get(key) || []), issue]);
  }
  const pct = (v, total) => `${((v / total) * 100).toFixed(2)}%`;
  const boxes = [];
  const numbers = [];
  for (const group of spots.values()) {
    for (const [order, { pin, index, severity, plain }] of group.entries()) {
      const x = Math.max(0, pin.x);
      const y = Math.max(0, pin.y);
      const cls = `sev-${severity}`;
      boxes.push(`<div class="pin-box ${cls}" style="left:${pct(x, width)};top:${pct(y, height)};width:${pct(Math.min(width - x, pin.width), width)};height:${pct(Math.min(height - y, pin.height), height)}"></div>`);
      numbers.push(`<a class="pin-num ${cls}" id="pin-${index}" href="#issue-${index}" title="${esc(plain.text)}" aria-label="${index}번 설명 보기" style="left:calc(max(0px, ${pct(x, width)} - ${group.length * 26}px) + ${order * 26}px);top:${pct(y, height)}">${index}</a>`);
    }
  }
  return boxes.concat(numbers).join('');
}

function renderComparison(comparison) {
  if (!comparison) return '';
  const when = new Date(comparison.previousAuditedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
  const line = (i) => `<li>${esc(i.label)} · ${esc(i.propertyLabel)}</li>`;
  const list = (title, items) => (items.length ? `<h3>${title}</h3><ul class="noise-list">${items.map(line).join('')}</ul>` : '');
  return `<section>
        <h2>이전 검수와 비교 (${esc(when)})</h2>
        <p class="compare-line"><strong class="good">해결 ${comparison.resolved.length}건</strong> · 남음 ${comparison.remainingCount}건 · 새로 생김 ${comparison.newIndexes.length}건${comparison.notChecked.length ? ` · 이번에 확인하지 않음 ${comparison.notChecked.length}건` : ''}</p>
        ${list('해결된 결함', comparison.resolved)}
        ${list('이번에 확인하지 않은 결함', comparison.notChecked)}
      </section>`;
}

const isHex = (value) => /^#[0-9A-F]{6}$/i.test(value);
const valueChip = (label, value, cls = '') => `<div class="value ${cls}"><dt>${label}</dt><dd>${isHex(value) ? `<i class="swatch" style="background:${value}"></i>` : ''}${esc(value)}</dd></div>`;

/** 쉬운 문장과 비교값을 먼저 보여 주고, 선택자와 CSS 값은 개발자용 칸으로 모읍니다. */
function renderIssue(issue, { isNew, hasPin }) {
  const { plain, index, severity } = issue;
  return `<li class="issue-row" id="issue-${index}">
          <span class="issue-idx sev-${severity}">${index}</span>
          <div class="issue-body">
            <h3>${esc(plain.text)}</h3>
            <p class="issue-meta"><span class="sev-tag sev-${severity}">${SEVERITIES[severity].label}</span>${isNew ? '<span class="status-pill st-fail">새로 생김</span>' : ''}<span>너비 ${esc(plain.widths)}</span>${plain.limit ? `<span>${esc(plain.limit)}를 넘음</span>` : ''}${hasPin ? `<a href="#pin-${index}">그림에서 보기</a>` : ''}</p>
            <dl class="values">${valueChip(plain.basis, plain.expected)}${plain.actual ? valueChip('화면', plain.actual, 'v-actual') : ''}</dl>
            <div class="dev">
              <strong>개발자용</strong>
              <p>${esc(issue.fixHint)}</p>${issue.requirement || issue.fixHint.includes(issue.selector) ? '' : `
              <p>선택자: ${esc(issue.selector)}</p>`}
            </div>
          </div>
        </li>`;
}

export function renderHtmlReport(audit) {
  const { meta, summary, issues, filteredNoise, undetermined, behaviorResults, viewportAudits, referenceImageDataUrl, primaryShotDataUrl, aiFixPrompt, comparison } = audit;
  const dateStr = new Date(meta.auditedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });

  // 두 그림의 배율이 다르면 더 큰 글자가 더 작아 보이므로, 원래 너비의 비율대로 나란히 놓습니다.
  const referenceWidth = meta.referenceWidth || meta.primaryShot.width;
  const primaryLabel = `${meta.primaryShot.width}px`;
  const primaryPins = renderPins(issues.filter((i) => !i.shot), meta.primaryShot.width, meta.primaryShot.height);
  const viewportPins = (viewportAudits || []).map((v) => renderPins(issues.filter((i) => i.shot === `vp${v.width}`), v.width, v.height));
  const pinned = [primaryPins, ...viewportPins].join('');
  const issuesRows = issues.length === 0
    ? `<p class="empty-note">${VERDICT[summary.verdict].empty}</p>`
    : `<ol class="issue-list">${issues.map((i) => renderIssue(i, {
        isNew: comparison?.newIndexes.includes(i.index),
        hasPin: pinned.includes(`id="pin-${i.index}"`)
      })).join('')}</ol>`;

  const behaviorRows = behaviorResults.length === 0
    ? `<p class="empty-note">입력된 요구사항 시나리오가 없습니다.</p>`
    : `<ul class="behavior-list">${behaviorResults.map((b) => `
      <li class="behavior-row">
        <span class="status-pill ${STATUS[b.status].cls}">${STATUS[b.status].label}</span>
        <div class="behavior-body">
          <div class="behavior-raw">${esc(b.raw)}</div>
          <div class="behavior-obs">${esc(b.observed)}</div>
        </div>
      </li>`).join('')}</ul>`;

  const noiseRows = filteredNoise.length === 0
    ? `<p class="empty-note">허용오차 안이라서 제외한 차이가 없습니다.</p>`
    : `<ul class="noise-list">${filteredNoise.map((n) => `
      <li><strong>${esc(n.label)} · ${esc(n.propertyLabel)}</strong>: 시안 ${esc(n.expected)}, 화면 ${esc(n.actual)}. ${esc(n.reason)}</li>`).join('')}</ul>`;

  const reviewSection = undetermined.length === 0 ? '' : `
      <section>
        <h2>판정 보류 (${undetermined.length}건)</h2>
        <p class="empty-note">근거가 부족해 결함으로도 통과로도 세지 않은 항목입니다. 직접 확인해 주세요.</p>
        <ul class="noise-list">${undetermined.map((u) => `<li><strong>${esc(u.label)} · ${esc(u.propertyLabel)}</strong>: ${esc(u.reason)}</li>`).join('')}</ul>
      </section>`;
  const scope = `시안과 화면을 비교하고, 화면 너비 ${meta.viewports.length}가지(${meta.viewports.join(', ')}px)${behaviorResults.length ? `와 요구사항 ${behaviorResults.length}개를` : '를'} 확인한 결과입니다.`;
  const severityGuide = issues.length === 0 ? '' : `<dl class="sev-guide">${Object.entries(SEVERITIES).map(([key, s]) => `
        <div><dt class="sev-${key}">${s.label} ${summary[`${key}Count`]}건</dt><dd><strong>${s.order}</strong> ${s.guide}</dd></div>`).join('')}
      </dl>`;
  const notices = (meta.notices || []).map((n) => `<p class="notice">${esc(n)}</p>`).join('');

  const viewportCards = (viewportAudits || []).map((v, i) => `
    <figure class="vp-card">
      <div class="vp-head">
        <strong>${esc(v.label)}</strong>
        <span class="status-pill ${v.overflowPx > 0 ? 'st-fail' : 'st-pass'}">${v.overflowPx > 0 ? `가로 +${v.overflowPx}px 넘침` : '가로 넘침 없음'}</span>
      </div>
      <div class="shot-stage">
        <img src="${v.screenshotDataUrl}" alt="${esc(v.label)} 화면 캡처" width="${v.width}" height="${v.height}" />
        ${viewportPins[i]}
      </div>
      <figcaption>${v.width <= TOUCH_MAX_WIDTH ? `터치 영역 부족 ${v.smallTargets.length}건 · ` : ''}단어 중간 줄바꿈 ${v.badHangulWrap.filter((b) => b.wordBreak !== 'keep-all').length}건 · 14px 미만 글자 ${v.smallFonts.length}건</figcaption>
    </figure>`).join('');

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>픽셀게이트 한글 검수 리포트: ${esc(meta.specName)}</title>
  <link rel="icon" href="data:," />
  <style>
    :root {
      color-scheme: light;
      --bg-canvas: #FFFFFF;
      --bg-subtle: #F5F5F7;
      --text-primary: #1D1D1F;
      --text-secondary: #57575C;
      --border-subtle: color-mix(in oklab, #1D1D1F 12%, transparent);
      --accent: #0066CC;
      --accent-soft: color-mix(in oklab, #0066CC 10%, transparent);
      --destructive: #C80013;
      --destructive-soft: color-mix(in oklab, #C80013 9%, transparent);
      --warning: #9E4F08;
      --warning-soft: color-mix(in oklab, #9E4F08 11%, transparent);
      --success: #18753A;
      --success-soft: color-mix(in oklab, #18753A 10%, transparent);
    }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
    body {
      margin: 0;
      background: var(--bg-subtle);
      color: var(--text-primary);
      font-family: "Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif;
      font-size: 1.0625rem;
      line-height: 1.6;
      word-break: keep-all;
      overflow-wrap: break-word;
      font-variant-numeric: tabular-nums;
    }
    .sheet {
      max-inline-size: 75rem;
      margin-inline: auto;
      padding: 2rem 1.5rem 3rem;
    }
    .paper {
      background: var(--bg-canvas);
      border-radius: 1rem;
      padding: 2rem;
      box-shadow: 0 1px 1px rgba(0,0,0,0.05), 0 24px 60px -22px rgba(0,0,0,0.18);
    }
    .report-top {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 1rem;
      padding-block-end: 1.5rem;
      border-block-end: 1px solid var(--border-subtle);
    }
    h1 {
      margin: 0;
      font-size: clamp(1.5rem, 1.35rem + 0.6vw, 1.875rem);
      line-height: 1.28;
      letter-spacing: -0.025em;
    }
    .meta-line {
      margin: 0.5rem 0 0;
      color: var(--text-secondary);
      font-size: 0.9375rem;
    }
    .top-actions {
      display: flex;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    button {
      min-block-size: 44px;
      padding: 0.625rem 1.125rem;
      border-radius: 0.5rem;
      font-size: 1rem;
      font-weight: 600;
      font-family: inherit;
      cursor: pointer;
      border: 1px solid var(--border-subtle);
      background: var(--bg-subtle);
      color: var(--text-primary);
    }
    button.primary {
      min-block-size: 48px;
      background: var(--accent);
      color: #FFFFFF;
      border-color: transparent;
    }
    :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .scope { margin: 0.25rem 0 0; color: var(--text-secondary); }
    .sev-guide { margin: 1.25rem 0 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.75rem; }
    .sev-guide > div { padding: 1rem 1.125rem; border: 1px solid var(--border-subtle); border-radius: 0.75rem; }
    .sev-guide dt { display: inline-block; padding: 0.125rem 0.75rem; border-radius: 999px; font-weight: 700; }
    .sev-guide dd { margin: 0.625rem 0 0; font-size: 0.9375rem; line-height: 1.55; color: var(--text-secondary); }
    .sev-guide dd strong { display: block; color: var(--text-primary); }
    .summary-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem 2.5rem;
      padding-block: 1.25rem;
      border-block-end: 1px solid var(--border-subtle);
    }
    .metric { display: flex; flex-direction: column; gap: 0.125rem; }
    .metric .label { font-size: 0.9375rem; color: var(--text-secondary); }
    .metric .val { font-size: 1.25rem; font-weight: 700; line-height: 1.3; }
    .metric small { font-size: 0.9375rem; font-weight: 500; color: var(--text-secondary); }
    section { margin-block-start: 2.25rem; }
    h2 {
      margin: 0 0 1rem;
      font-size: 1.25rem;
      line-height: 1.35;
      letter-spacing: -0.02em;
    }
    .compare-grid {
      display: flex;
      align-items: flex-start;
      gap: 1.5rem;
    }
    /* 안쪽 여백과 테두리를 뺀 나머지를 그림의 원래 너비 비율대로 나눕니다. */
    .shot-frame {
      flex: var(--shown) 1 calc(2rem + 2px);
      min-inline-size: 0;
      margin: 0;
      background: var(--bg-subtle);
      border-radius: 0.75rem;
      padding: 1rem;
    }
    .shot-frame figcaption {
      font-size: 0.9375rem;
      font-weight: 600;
      color: var(--text-secondary);
      margin-block-end: 0.75rem;
    }
    .shot-stage {
      position: relative;
      background: #FFFFFF;
      border-radius: 0.5rem;
      overflow: hidden;
      border: 1px solid var(--border-subtle);
    }
    .shot-stage img { display: block; width: 100%; height: auto; }
    .pin-box {
      position: absolute;
      border: 2px solid var(--destructive);
      background: rgba(200, 0, 19, 0.08);
      border-radius: 4px;
      pointer-events: none;
    }
    .pin-box.sev-major { border-color: var(--warning); background: rgba(158, 79, 8, 0.09); }
    .pin-num, .pin-num.sev-critical {
      position: absolute;
      margin-block-start: -12px;
      min-inline-size: 24px;
      block-size: 24px;
      padding-inline: 5px;
      border-radius: 999px;
      background: var(--destructive);
      color: #FFFFFF;
      font-size: 0.875rem;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      text-decoration: none;
      scroll-margin-block: 40vh;
    }
    /* 옆 번호와 겹치지 않는 위아래로만 누를 자리를 넓힙니다. */
    .pin-num::after { content: ""; position: absolute; inset: -10px 0; }
    .pin-num:hover, .pin-num:target { box-shadow: 0 0 0 3px #FFFFFF, 0 0 0 6px var(--text-primary); z-index: 1; }
    .pin-num.sev-major { background: var(--warning); color: #FFFFFF; }
    .pin-box.sev-minor { border-color: var(--accent); }
    .pin-num.sev-minor { background: var(--accent); color: #FFFFFF; }
    .issue-list, .behavior-list { list-style: none; margin: 0; padding: 0; }
    .issue-row {
      display: grid;
      grid-template-columns: 2rem minmax(0, 1fr);
      gap: 1rem;
      padding: 1.5rem 0.75rem;
      border-block-end: 1px solid var(--border-subtle);
      scroll-margin-block-start: 1rem;
    }
    .issue-row:target { background: var(--accent-soft); border-radius: 0.75rem; }
    .issue-idx {
      inline-size: 2rem;
      block-size: 2rem;
      display: grid;
      place-items: center;
      border-radius: 999px;
      font-weight: 700;
    }
    .issue-idx.sev-critical { background: var(--destructive); color: #FFFFFF; }
    .issue-idx.sev-major { background: var(--warning); color: #FFFFFF; }
    .issue-idx.sev-minor { background: var(--accent); color: #FFFFFF; }
    .issue-body h3 { margin: 0; font-size: 1.1875rem; line-height: 1.5; letter-spacing: -0.015em; }
    .issue-meta {
      margin: 0.375rem 0 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem 0.875rem;
      font-size: 0.9375rem;
      color: var(--text-secondary);
    }
    .issue-meta a { display: inline-flex; align-items: center; min-block-size: 44px; color: var(--accent); font-weight: 600; text-underline-offset: 0.2em; }
    .sev-tag, .status-pill {
      display: inline-block;
      padding: 0.125rem 0.625rem;
      border-radius: 999px;
      font-size: 0.875rem;
      font-weight: 600;
    }
    .sev-critical, .st-fail { background: var(--destructive-soft); color: var(--destructive); }
    .sev-major { background: var(--warning-soft); color: var(--warning); }
    .sev-minor { background: var(--accent-soft); color: var(--accent); }
    .st-review { background: var(--warning-soft); color: var(--warning); }
    .st-pass { background: var(--success-soft); color: var(--success); }
    .values { margin: 0.5rem 0 0; display: flex; flex-wrap: wrap; gap: 0.5rem 2rem; }
    .value { display: flex; align-items: baseline; gap: 0.625rem; min-inline-size: 0; }
    .value dt { flex: none; color: var(--text-secondary); }
    .value dd { margin: 0; font-size: 1.125rem; font-weight: 700; overflow-wrap: anywhere; }
    .value.v-actual dd { color: var(--destructive); }
    .swatch { display: inline-block; inline-size: 1.125rem; block-size: 1.125rem; margin-inline-end: 0.5rem; border-radius: 0.25rem; vertical-align: -0.1875rem; box-shadow: inset 0 0 0 1px var(--border-subtle); }
    .dev {
      margin-block-start: 1rem;
      padding: 0.75rem 1rem;
      background: var(--bg-subtle);
      border-radius: 0.5rem;
      font-size: 0.9375rem;
      color: var(--text-secondary);
      overflow-wrap: anywhere;
    }
    .dev p { margin: 0.125rem 0 0; }
    .dev strong { font-size: 0.875rem; }
    .behavior-row {
      display: flex;
      align-items: flex-start;
      gap: 0.875rem;
      padding-block: 0.875rem;
      border-block-end: 1px solid var(--border-subtle);
    }
    .behavior-raw { font-weight: 600; }
    .behavior-obs { font-size: 0.9375rem; color: var(--text-secondary); margin-block-start: 0.25rem; }
    .vp-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: 1.25rem;
    }
    .vp-card {
      margin: 0;
      background: var(--bg-subtle);
      padding: 1rem;
      border-radius: 0.75rem;
    }
    .vp-head { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; margin-block-end: 0.75rem; font-size: 0.9375rem; }
    .vp-card img { width: 100%; height: auto; border-radius: 0.5rem; border: 1px solid var(--border-subtle); display: block; }
    .vp-card figcaption { margin-block-start: 0.5rem; font-size: 0.875rem; color: var(--text-secondary); }
    details {
      background: var(--bg-subtle);
      border-radius: 0.75rem;
      padding: 1rem 1.25rem;
    }
    summary { font-weight: 600; cursor: pointer; min-block-size: 44px; display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
    summary::-webkit-details-marker { display: none; }
    summary::after { content: ""; flex: none; inline-size: 0.625rem; block-size: 0.625rem; margin-inline-end: 0.25rem; border: solid currentColor; border-width: 0 2px 2px 0; transform: translateY(-25%) rotate(45deg); }
    details[open] > summary::after { transform: translateY(25%) rotate(225deg); }
    .noise-list { margin: 0.75rem 0 0; padding-inline-start: 1.25rem; font-size: 0.9375rem; color: var(--text-secondary); }
    .noise-list li { margin-block: 0.375rem; }
    .prompt-box {
      background: var(--bg-subtle);
      border-radius: 0.75rem;
      padding: 1.25rem;
    }
    pre {
      margin: 0.75rem 0 0;
      white-space: pre-wrap;
      font-family: "SF Mono", "JetBrains Mono", ui-monospace, Menlo, monospace;
      font-size: 0.9375rem;
      line-height: 1.55;
      color: var(--text-primary);
    }
    .empty-note { color: var(--text-secondary); margin: 0; }
    .lede { margin-block: -0.75rem 1rem; }
    .verdict { margin: 1.5rem 0 0; font-size: 1.625rem; line-height: 1.35; font-weight: 700; letter-spacing: -0.02em; }
    .v-fail { color: var(--destructive); }
    .v-review { color: var(--warning); }
    .v-pass, .good { color: var(--success); }
    .notice { margin: 0.75rem 0 0; padding: 0.75rem 1rem; border-radius: 0.5rem; background: var(--warning-soft); color: var(--warning); font-size: 0.9375rem; }
    .compare-line { margin: 0; }
    h3 { margin: 1rem 0 0; font-size: 1rem; }
    .meta-line { overflow-wrap: anywhere; }
    @media (max-width: 42em) {
      .compare-grid { flex-direction: column; }
      .shot-frame { flex: none; inline-size: 100%; }
      .shot-frame .shot-stage { inline-size: calc(100% * var(--shown) / var(--widest)); }
    }
    @media (max-width: 40em) {
      .sheet { padding: 0; }
      .paper { border-radius: 0; box-shadow: none; padding: 1.25rem 1rem 2rem; }
      .sev-guide { grid-template-columns: minmax(0, 1fr); gap: 0; }
      .sev-guide > div { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.75rem; align-items: start; padding: 0.75rem 0; border: 0; border-block-start: 1px solid var(--border-subtle); border-radius: 0; }
      .sev-guide dd { margin: 0; }
      .issue-row { gap: 0.75rem; padding-inline: 0; }
    }
    @media print {
      /* 배경 인쇄를 끈 PDF에서도 번호와 심각도 색이 남아야 그림과 설명을 이을 수 있습니다. */
      * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      h2, h3 { break-after: avoid; }
      .issue-row, .vp-card, .behavior-row { break-inside: avoid; }
      body { background: #FFFFFF; }
      .sheet { padding: 0; max-inline-size: none; }
      .paper { box-shadow: none; padding: 0; }
      .top-actions, #copy-prompt-btn, .issue-meta a, .screen-only { display: none; }
    }
  </style>
</head>
<body>
  <main class="sheet">
    <article class="paper">
      <header class="report-top">
        <div>
          <h1>${esc(meta.specName)} 검수 리포트</h1>
          <p class="meta-line">대상: ${esc(meta.targetUrl)} · 허용오차: ${esc(meta.toleranceLabel)} · 생성 시각: ${esc(dateStr)}</p>
        </div>
        <div class="top-actions">
          <button type="button" onclick="window.print()">PDF로 인쇄</button>
          <button type="button" class="primary" id="copy-prompt-top">AI 수정 지시서 복사</button>
        </div>
      </header>

      <p class="verdict ${VERDICT[summary.verdict].cls}">${VERDICT[summary.verdict].title(summary)}</p>
      ${notices}
      <p class="scope">${esc(scope)}</p>
      ${severityGuide}
      <div class="summary-strip">
        <div class="metric"><span class="label">확인한 항목 가운데 통과</span><span class="val">${summary.checkedCount}개 중 ${summary.passedCount}개 <small>${summary.passRate}%</small></span></div>
        <div class="metric"><span class="label">버튼·입력 동작 통과</span><span class="val">${summary.behaviorTotalCount}개 중 ${summary.behaviorPassedCount}개</span></div>
        <div class="metric"><span class="label">작은 차이라서 제외</span><span class="val">${summary.filteredNoiseCount}건</span></div>
        <div class="metric"><span class="label">판정 보류</span><span class="val">${summary.undeterminedCount}건</span></div>
      </div>

      ${renderComparison(comparison)}

      <section>
        <h2>시안과 실제 화면 (너비 ${primaryLabel})</h2>${primaryPins ? '\n        <p class="empty-note lede screen-only">번호를 누르면 그 결함의 설명으로 이동합니다.</p>' : ''}
        <div class="compare-grid" style="--widest:${Math.max(referenceWidth, meta.primaryShot.width)}">
          <figure class="shot-frame" style="--shown:${referenceWidth}">
            <figcaption>시안: 이렇게 만들기로 한 화면</figcaption>
            <div class="shot-stage">
              ${referenceImageDataUrl ? `<img src="${referenceImageDataUrl}" alt="피그마 기준 시안" />` : `<p class="empty-note" style="padding:1.5rem;">시안 이미지가 첨부되지 않았습니다.</p>`}
            </div>
          </figure>
          <figure class="shot-frame" style="--shown:${meta.primaryShot.width}">
            <figcaption>실제로 만든 화면</figcaption>
            <div class="shot-stage">
              <img src="${primaryShotDataUrl}" alt="실제 구현 화면 캡처" width="${meta.primaryShot.width}" height="${meta.primaryShot.height}" />
              ${primaryPins}
            </div>
          </figure>
        </div>
      </section>

      <section>
        <h2>고칠 결함 ${summary.totalIssues}건</h2>
        ${issuesRows}
      </section>

      <section>
        <h2>버튼·입력 동작 확인</h2>
        ${behaviorRows}
      </section>
${reviewSection}

      <section>
        <h2>너비별 화면</h2>
        <div class="vp-grid">${viewportCards}</div>
      </section>

      <section>
        <details>
          <summary>작은 차이라서 제외한 항목 ${summary.filteredNoiseCount}건</summary>
          <p class="empty-note">허용오차는 ${esc(meta.toleranceLabel)}입니다. 이 범위 안의 차이는 결함으로 세지 않습니다.</p>
          ${noiseRows}
        </details>
      </section>

      <section>
        <h2>개발자에게 전달할 AI 수정 지시서</h2>
        <p class="empty-note lede">개발자에게 보내거나 클로드 코드·커서에 그대로 붙여 넣으세요.</p>
        <div class="prompt-box">
          <button type="button" class="primary" id="copy-prompt-btn">수정 지시서 전체 복사</button>
          <pre id="ai-fix-prompt">${esc(aiFixPrompt)}</pre>
        </div>
      </section>
    </article>
  </main>
  <script>
    async function copyFixPrompt(btn) {
      const text = document.getElementById('ai-fix-prompt')?.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      const prev = btn.textContent;
      btn.textContent = '복사 완료';
      setTimeout(() => { btn.textContent = prev; }, 1800);
    }
    document.getElementById('copy-prompt-top')?.addEventListener('click', (e) => copyFixPrompt(e.currentTarget));
    document.getElementById('copy-prompt-btn')?.addEventListener('click', (e) => copyFixPrompt(e.currentTarget));
  </script>
</body>
</html>`;
}
