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

export function renderHtmlReport(audit) {
  const { meta, summary, issues, filteredNoise, behaviorResults, viewportAudits, referenceImageDataUrl, primaryShotDataUrl, aiFixPrompt } = audit;
  const dateStr = new Date(meta.auditedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });

  // 1280x800 기준 핀 좌표 계산 (% 단위로 반응형 이미지에 정확히 배치, 동일 요소 다중 이슈는 번호 겹침 방지 오프셋)
  const coordCounts = new Map();
  const pinsHtml = issues
    .filter((i) => i.pin && i.pin.width > 0 && i.pin.height > 0)
    .map((i) => {
      const key = `${i.pin.x}:${i.pin.y}`;
      const stackIdx = coordCounts.get(key) || 0;
      coordCounts.set(key, stackIdx + 1);
      const leftPct = Math.min(96, Math.max(1, (i.pin.x / 1280) * 100));
      const topPct = Math.min(94, Math.max(1, (i.pin.y / 800) * 100));
      const wPct = Math.min(100 - leftPct, (i.pin.width / 1280) * 100);
      const hPct = Math.min(100 - topPct, (i.pin.height / 800) * 100);
      const numLeft = -10 + stackIdx * 26;
      return `<div class="pin-box ${SEV_META[i.severity]?.cls || ''}" style="left:${leftPct.toFixed(2)}%;top:${topPct.toFixed(2)}%;width:${wPct.toFixed(2)}%;height:${hPct.toFixed(2)}%;" title="#${i.index} ${esc(i.label)}">
        <span class="pin-num" style="left:${numLeft}px;">${i.index}</span>
      </div>`;
    })
    .join('');

  const issuesRows = issues.length === 0
    ? `<p class="empty-note">발견된 실제 불일치 항목이 없습니다. 납품 기준을 통과했습니다.</p>`
    : `<ol class="issue-list">${issues.map((i) => {
        const sm = SEV_META[i.severity] || SEV_META.minor;
        return `<li class="issue-row">
          <div class="issue-head">
            <span class="issue-idx">#${i.index}</span>
            <span class="sev-tag ${sm.cls}">${sm.label}</span>
            <strong class="issue-title">${esc(i.label)}</strong>
            <span class="issue-meta">${esc(i.category)} · ${esc(i.viewport)}</span>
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
        <span class="status-pill ${b.passed ? 'st-pass' : 'st-fail'}">${b.passed ? '통과' : '실패'}</span>
        <div class="behavior-body">
          <div class="behavior-raw">${esc(b.raw)}</div>
          <div class="behavior-obs">${esc(b.observed)}</div>
        </div>
      </li>`).join('')}</ul>`;

  const noiseRows = filteredNoise.length === 0
    ? `<p class="empty-note">허용오차 내에서 제외된 1px 오탐 항목이 없습니다.</p>`
    : `<ul class="noise-list">${filteredNoise.map((n) => `
      <li><strong>${esc(n.label)} · ${esc(n.propertyLabel)}</strong> — 기준 ${esc(n.expected)} / 실측 ${esc(n.actual)} (${esc(n.reason)})</li>`).join('')}</ul>`;

  const viewportCards = (viewportAudits || []).map((v) => `
    <figure class="vp-card">
      <div class="vp-head">
        <strong>${esc(v.label)}</strong>
        <span class="status-pill ${v.overflowPx > 0 ? 'st-fail' : 'st-pass'}">${v.overflowPx > 0 ? `가로 +${v.overflowPx}px 넘침` : '가로 넘침 없음'}</span>
      </div>
      <img src="${v.screenshotDataUrl}" alt="${esc(v.label)} 렌더링 캡처" loading="lazy" />
      <figcaption>터치 영역 부족 ${v.smallTargets.length}건 · 한글 어절 깨짐 ${v.badHangulWrap.length}건 · 14px 미만 글자 ${v.smallFonts.length}건</figcaption>
    </figure>`).join('');

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>픽셀게이트 한글 검수 리포트 — ${esc(meta.specName)}</title>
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
    .pin-num {
      position: absolute;
      top: -12px;
      left: -10px;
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
    .pin-box.sev-major .pin-num { background: var(--warning); }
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
    @media print {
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

      <div class="summary-strip" aria-label="검수 요약">
        <div class="metric"><span class="label">종합 통과율</span><span class="val ${summary.passRate >= 85 ? 'good' : 'danger'}">${summary.passRate}%</span></div>
        <div class="metric"><span class="label">수정 필요 (치명·주요·참고)</span><span class="val danger">${summary.totalIssues}건 (${summary.criticalCount}/${summary.majorCount}/${summary.minorCount})</span></div>
        <div class="metric"><span class="label">자동 제외한 1px 오탐</span><span class="val good">${summary.filteredNoiseCount}건</span></div>
        <div class="metric"><span class="label">동작 요구사항 통과</span><span class="val">${summary.behaviorPassedCount}/${summary.behaviorTotalCount}</span></div>
      </div>

      <section>
        <h2>1. 시안 대조 및 오차 핀 위치 (1280px 기준)</h2>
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
              ${pinsHtml}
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

      <section>
        <h2>4. 국내 주요 해상도 반응형 캡처</h2>
        <div class="vp-grid">${viewportCards}</div>
      </section>

      <section>
        <details>
          <summary>자동 제외된 1px 미세 오탐 내역 (${summary.filteredNoiseCount}건) 펼쳐 보기</summary>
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
