/**
 * DESIGN.md (§1–§6) 기준을 준수하는 단일 HTML + PDF 인쇄용 한글 검수 리포트 생성기.
 */

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SEV_META = {
  critical: { label: '치명', cls: 'sev-critical' },
  major: { label: '주요', cls: 'sev-major' },
  minor: { label: '참고', cls: 'sev-minor' }
};

const VERDICT = {
  fail: { title: (s) => `수정할 결함이 ${s.totalIssues}건 있습니다`, cls: 'v-fail', empty: '' },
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
    for (const [order, { pin, index, severity, label }] of group.entries()) {
      const x = Math.max(0, pin.x);
      const y = Math.max(0, pin.y);
      const cls = SEV_META[severity].cls;
      boxes.push(`<div class="pin-box ${cls}" style="left:${pct(x, width)};top:${pct(y, height)};width:${pct(Math.min(width - x, pin.width), width)};height:${pct(Math.min(height - y, pin.height), height)}"></div>`);
      numbers.push(`<span class="pin-num ${cls}" title="#${index} ${esc(label)}" style="left:calc(max(0px, ${pct(x, width)} - ${group.length * 26}px) + ${order * 26}px);top:${pct(y, height)}">${index}</span>`);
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

export function renderHtmlReport(audit) {
  const { meta, summary, issues, filteredNoise, undetermined, behaviorResults, viewportAudits, referenceImageDataUrl, primaryShotDataUrl, aiFixPrompt, comparison } = audit;
  const dateStr = new Date(meta.auditedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });

  const primaryLabel = `${meta.primaryShot.width}px`;
  const issuesRows = issues.length === 0
    ? `<p class="empty-note">${VERDICT[summary.verdict].empty}</p>`
    : `<ol class="issue-list">${issues.map((i) => {
        const sm = SEV_META[i.severity] || SEV_META.minor;
        return `<li class="issue-row">
          <div class="issue-head">
            <span class="issue-idx">#${i.index}</span>
            <span class="sev-tag ${sm.cls}">${sm.label}</span>
            <strong class="issue-title">${esc(i.label)}</strong>${comparison?.newIndexes.includes(i.index) ? '<span class="status-pill st-fail">새로 생김</span>' : ''}
            <span class="issue-meta">${esc(i.category)} · ${esc(i.viewports.join(', '))}</span>
          </div>
          <div class="issue-diff">
            <div><span class="k">기준 (${esc(i.token)})</span><span class="v">${esc(i.expected)}</span></div>
            <div><span class="k">실측 (${esc(i.selector)})</span><span class="v v-actual">${esc(i.actual)} (${esc(i.deltaText)})</span></div>
          </div>
          <p class="issue-hint">${esc(i.fixHint)}</p>
        </li>`;
      }).join('')}</ol>`;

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
      <li><strong>${esc(n.label)} · ${esc(n.propertyLabel)}</strong>: 기준 ${esc(n.expected)}, 실측 ${esc(n.actual)}. ${esc(n.reason)}</li>`).join('')}</ul>`;

  const reviewSection = undetermined.length === 0 ? '' : `
      <section>
        <h2>판정 보류 (${undetermined.length}건)</h2>
        <p class="empty-note">근거가 부족해 결함으로도 통과로도 세지 않은 항목입니다. 직접 확인해 주세요.</p>
        <ul class="noise-list">${undetermined.map((u) => `<li><strong>${esc(u.label)} · ${esc(u.propertyLabel)}</strong>: ${esc(u.reason)}</li>`).join('')}</ul>
      </section>`;
  const notices = (meta.notices || []).map((n) => `<p class="notice">${esc(n)}</p>`).join('');

  const viewportCards = (viewportAudits || []).map((v) => `
    <figure class="vp-card">
      <div class="vp-head">
        <strong>${esc(v.label)}</strong>
        <span class="status-pill ${v.overflowPx > 0 ? 'st-fail' : 'st-pass'}">${v.overflowPx > 0 ? `가로 +${v.overflowPx}px 넘침` : '가로 넘침 없음'}</span>
      </div>
      <div class="shot-stage">
        <img src="${v.screenshotDataUrl}" alt="${esc(v.label)} 화면 캡처" loading="lazy" />
        ${renderPins(issues.filter((i) => i.shot === `vp${v.width}`), v.width, v.height)}
      </div>
      <figcaption>터치 영역 부족 ${v.smallTargets.length}건 · 단어 중간 줄바꿈 ${v.badHangulWrap.filter((b) => b.wordBreak !== 'keep-all').length}건 · 14px 미만 글자 ${v.smallFonts.length}건</figcaption>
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
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .summary-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 1.5rem 2.5rem;
      padding-block: 1.25rem;
      border-block-end: 1px solid var(--border-subtle);
    }
    .metric { display: flex; flex-direction: column; gap: 0.25rem; }
    .metric .label { font-size: 0.9375rem; color: var(--text-secondary); }
    .metric .val { font-size: 1.5rem; font-weight: 700; line-height: 1.2; }
    .metric .val.danger { color: var(--destructive); }
    .metric .val.good { color: var(--success); }
    section { margin-block-start: 2.25rem; }
    h2 {
      margin: 0 0 1rem;
      font-size: 1.25rem;
      line-height: 1.35;
      letter-spacing: -0.02em;
    }
    .compare-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 1.5rem;
    }
    .shot-frame {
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
    }
    .pin-num.sev-major { background: var(--warning); color: #FFFFFF; }
    .pin-box.sev-minor { border-color: var(--accent); }
    .pin-num.sev-minor { background: var(--accent); color: #FFFFFF; }
    .issue-list, .behavior-list { list-style: none; margin: 0; padding: 0; }
    .issue-row {
      padding-block: 1.125rem;
      border-block-end: 1px solid var(--border-subtle);
    }
    .issue-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 0.75rem;
    }
    .issue-idx { font-weight: 700; color: var(--text-secondary); font-size: 0.9375rem; }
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
    .issue-title { font-size: 1.0625rem; }
    .issue-meta { font-size: 0.9375rem; color: var(--text-secondary); margin-inline-start: auto; }
    .issue-diff {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 0.75rem;
      margin-block: 0.75rem;
      padding: 0.875rem 1rem;
      background: var(--bg-subtle);
      border-radius: 0.5rem;
      font-size: 0.9375rem;
    }
    .issue-diff .k { display: block; color: var(--text-secondary); font-size: 0.875rem; }
    .issue-diff .v { font-weight: 600; font-family: "SF Mono", ui-monospace, Menlo, monospace; }
    .issue-diff .v-actual { color: var(--destructive); }
    .issue-hint { margin: 0; font-size: 0.9375rem; color: var(--text-secondary); max-inline-size: 72ch; }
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
    summary { font-weight: 600; cursor: pointer; min-block-size: 44px; display: flex; align-items: center; }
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
    .verdict { margin: 1.5rem 0 0; font-size: 1.375rem; font-weight: 700; letter-spacing: -0.02em; }
    .v-fail { color: var(--destructive); }
    .v-review { color: var(--warning); }
    .v-pass, .good { color: var(--success); }
    .notice { margin: 0.75rem 0 0; padding: 0.75rem 1rem; border-radius: 0.5rem; background: var(--warning-soft); color: var(--warning); font-size: 0.9375rem; }
    .compare-line { margin: 0; }
    h3 { margin: 1rem 0 0; font-size: 1rem; }
    .meta-line, .issue-diff .v { overflow-wrap: anywhere; }
    @media (max-width: 40em) {
      .sheet { padding: 0; }
      .paper { border-radius: 0; box-shadow: none; padding: 1.25rem 1rem 2rem; }
      .issue-meta { margin-inline-start: 0; inline-size: 100%; }
    }
    @media print {
      .issue-row, .vp-card, .behavior-row { break-inside: avoid; }
      body { background: #FFFFFF; }
      .sheet { padding: 0; max-inline-size: none; }
      .paper { box-shadow: none; padding: 0; }
      .top-actions, #copy-prompt-btn { display: none; }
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
      <div class="summary-strip">
        <div class="metric"><span class="label">비교 항목 통과율</span><span class="val">${summary.passRate}%</span></div>
        <div class="metric"><span class="label">수정 필요 (치명·주요·참고)</span><span class="val ${summary.totalIssues ? 'danger' : ''}">${summary.totalIssues}건 (${summary.criticalCount}/${summary.majorCount}/${summary.minorCount})</span></div>
        <div class="metric"><span class="label">제외한 1px 오탐</span><span class="val">${summary.filteredNoiseCount}건</span></div>
        <div class="metric"><span class="label">판정 보류</span><span class="val">${summary.undeterminedCount}건</span></div>
        <div class="metric"><span class="label">동작 요구사항 통과</span><span class="val">${summary.behaviorPassedCount}/${summary.behaviorTotalCount}</span></div>
      </div>

      ${renderComparison(comparison)}

      <section>
        <h2>1. 시안 대조 및 오차 핀 위치 (${primaryLabel} 기준)</h2>
        <div class="compare-grid">
          <figure class="shot-frame">
            <figcaption>피그마 기준 시안</figcaption>
            <div class="shot-stage">
              ${referenceImageDataUrl ? `<img src="${referenceImageDataUrl}" alt="피그마 기준 시안" />` : `<p class="empty-note" style="padding:1.5rem;">시안 이미지가 첨부되지 않았습니다.</p>`}
            </div>
          </figure>
          <figure class="shot-frame">
            <figcaption>실제 구현 화면 (불일치 번호 핀 표시)</figcaption>
            <div class="shot-stage">
              <img src="${primaryShotDataUrl}" alt="실제 구현 화면 캡처" />
              ${renderPins(issues.filter((i) => !i.shot), meta.primaryShot.width, meta.primaryShot.height)}
            </div>
          </figure>
        </div>
      </section>

      <section>
        <h2>2. 실제 수정이 필요한 불일치 항목 (${summary.totalIssues}건)</h2>
        ${issuesRows}
      </section>

      <section>
        <h2>3. 요구사항 및 동작 스모크 테스트 (${summary.behaviorPassedCount}/${summary.behaviorTotalCount})</h2>
        ${behaviorRows}
      </section>
${reviewSection}

      <section>
        <h2>4. 해상도별 화면 캡처</h2>
        <div class="vp-grid">${viewportCards}</div>
      </section>

      <section>
        <details>
          <summary>허용오차 안이라서 제외한 차이 (${summary.filteredNoiseCount}건)</summary>
          ${noiseRows}
        </details>
      </section>

      <section>
        <h2>5. 개발자 전달용 AI 수정 지시서 (클로드 코드·커서 붙여넣기용)</h2>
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
