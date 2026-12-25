const state = {
  demos: [],
  lastResult: null,
  lastTrigger: null
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

/** 주소의 # 뒤가 지금 화면입니다. 새로고침과 뒤로 가기가 그대로 통합니다. 예) #report/audit-1798033558626 */
function currentRoute() {
  const [view, id = ''] = location.hash.slice(1).split('/');
  return $(`[data-panel="${CSS.escape(view)}"]`) ? { view, id } : { view: 'audit', id: '' };
}

function showRoute() {
  const { view, id } = currentRoute();
  $$('.view-panel').forEach((panel) => {
    panel.hidden = panel.dataset.panel !== view;
  });
  $$('.rail-btn[data-view]').forEach((btn) => {
    if (btn.dataset.view === view) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  if (view === 'report') showReports(id);
}

const goTo = (route) => { location.hash = route; };

async function fetchAudits() {
  const res = await fetch('/api/audits');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()).audits;
}

const shortDate = (iso) => new Date(iso).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function outcomeOf({ detail, summary }) {
  if (detail !== 'full') return { text: '요약 없음', cls: '' };
  if (summary.verdict === 'pass') return { text: '통과', cls: 'is-pass' };
  if (summary.verdict === 'review') return { text: '확인 필요', cls: 'is-review' };
  return { text: `결함 ${summary.totalIssues}건`, cls: 'is-fail' };
}

function historyItem(audit, selected) {
  const outcome = outcomeOf(audit);
  const link = document.createElement('a');
  link.href = `#report/${audit.id}`;
  if (selected) link.setAttribute('aria-current', 'true');
  const add = (cls, text) => {
    const span = document.createElement('span');
    span.className = cls;
    span.textContent = text;
    link.append(span);
  };
  add('history-when', shortDate(audit.auditedAt));
  add(`history-outcome ${outcome.cls}`, outcome.text);
  add('history-name', audit.meta?.specName || '이전 버전에서 만든 리포트');
  if (audit.meta) add('history-name', audit.meta.targetUrl);
  const item = document.createElement('li');
  item.append(link);
  return item;
}

/** 저장된 검수를 모두 보여 줍니다. 고른 리포트가 없으면 가장 최근 것을 엽니다. */
async function showReports(id) {
  const errorBox = $('#report-error');
  errorBox.hidden = true;
  let audits;
  try {
    audits = await fetchAudits();
  } catch {
    errorBox.textContent = '저장된 리포트를 불러오지 못했습니다. 픽셀게이트 서버(npm start)가 실행 중인지 확인해 주세요.';
    errorBox.hidden = false;
    return;
  }
  const now = currentRoute();
  if (now.view !== 'report' || now.id !== id) return;

  $('#report-empty').hidden = audits.length > 0;
  $('#report-layout').hidden = audits.length === 0;
  const open = audits.find((a) => a.id === id) || audits[0];
  $('#btn-print-report').hidden = !open;
  $('#btn-save-report').hidden = !open;
  if (id && open?.id !== id) {
    errorBox.textContent = '이 주소의 리포트는 지워졌거나 없습니다. 가장 최근 리포트를 대신 열었습니다.';
    errorBox.hidden = audits.length === 0;
  }
  if (!open) return;
  history.replaceState(null, '', `#report/${open.id}`);

  $('#history-title').textContent = `저장된 검수 ${audits.length}건`;
  const list = $('#report-list');
  list.replaceChildren(...audits.map((a) => historyItem(a, a === open)));
  // scrollIntoView는 화면 전체까지 움직이므로 목록 안에서만 맞춥니다.
  const selected = list.querySelector('[aria-current]').parentElement;
  if (selected.offsetTop + selected.offsetHeight > list.scrollTop + list.clientHeight || selected.offsetTop < list.scrollTop) list.scrollTop = selected.offsetTop;

  const save = $('#btn-save-report');
  save.href = open.reportUrl;
  save.download = `${open.id}.html`;
  const frame = $('#report-frame');
  // src를 바꾸면 뒤로 가기에 빈 단계가 하나 더 생깁니다.
  if (frame.contentWindow.location.pathname !== open.reportUrl) frame.contentWindow.location.replace(open.reportUrl);
}

async function offerLastReport() {
  const [last] = await fetchAudits().catch(() => []);
  if (!last) return;
  const link = $('#btn-last-report');
  link.href = `#report/${last.id}`;
  link.textContent = `마지막 리포트 열기 (${shortDate(last.auditedAt)})`;
  link.hidden = false;
}

async function loadDemos() {
  try {
    const res = await fetch('/api/demos');
    const data = await res.json();
    state.demos = data.demos || [];
    if (data.mcpServerPath) {
      const snippet = $('#mcp-config-snippet');
      if (snippet) {
        snippet.textContent = JSON.stringify({
          mcpServers: {
            pixelgate: {
              command: 'node',
              args: [data.mcpServerPath],
              env: { FIGMA_TOKEN: '선택_피그마_토큰' }
            }
          }
        }, null, 2);
      }
    }
    applyDemo('demo://commerce-detail');
  } catch {
    $('#target-url').value = `${location.origin}/demo/commerce`;
  }
}

function applyDemo(figmaUrl) {
  const found = state.demos.find((d) => d.figmaUrl === figmaUrl);
  if (!found) return;
  $('#demo-select').value = found.figmaUrl;
  $('#figma-url').value = found.figmaUrl;
  $('#target-url').value = found.targetUrl;
  $('#requirements-text').value = found.requirementsText;
}

function showError(msg) {
  const box = $('#audit-error');
  box.textContent = msg;
  box.hidden = false;
  // 좁은 화면에서는 안내가 긴 입력란 아래에 있어 누른 뒤 아무 변화가 없는 것처럼 보입니다.
  box.scrollIntoView({ block: 'center' });
}

function clearError() {
  const box = $('#audit-error');
  box.textContent = '';
  box.hidden = true;
}

function renderSummary(data) {
  const { summary, meta, issues, aiFixPrompt, reportUrl, reportId } = data;
  $('#result-empty').hidden = true;
  $('#result-loading').hidden = true;
  $('#result-ready').hidden = false;

  $('#res-title').textContent = `${meta.specName}`;
  $('#res-meta').textContent = `소요 시간 ${(summary.durationMs / 1000).toFixed(1)}초 · 허용오차 ${meta.toleranceLabel}`;

  $('#res-notices').textContent = meta.notices.join(' ');

  const dl = $('#btn-download-html');
  dl.href = reportUrl;
  dl.download = reportId;

  $('#res-summary').innerHTML = `
    <div class="stat"><span class="stat-k">고칠 결함</span><span class="stat-v ${summary.totalIssues ? 'danger' : ''}">${summary.totalIssues}건</span></div>
    <div class="stat"><span class="stat-k">확인한 항목 가운데 통과</span><span class="stat-v">${summary.checkedCount}개 중 ${summary.passedCount}개</span></div>
    <div class="stat"><span class="stat-k">버튼·입력 동작 통과</span><span class="stat-v">${summary.behaviorTotalCount}개 중 ${summary.behaviorPassedCount}개</span></div>
    <div class="stat"><span class="stat-k">작은 차이라서 제외</span><span class="stat-v">${summary.filteredNoiseCount}건</span></div>
    <div class="stat"><span class="stat-k">판정 보류</span><span class="stat-v">${summary.undeterminedCount}건</span></div>
  `;

  const sevKo = { critical: '치명', major: '주요', minor: '참고' };
  $('#res-issues-title').textContent = issues.length > 0 ? '먼저 고칠 결함' : '검수 결과';
  const listEl = $('#res-issues');
  if (!issues || issues.length === 0) {
    listEl.innerHTML = summary.verdict === 'pass'
      ? '<li><strong>비교한 항목이 모두 통과했습니다.</strong></li>'
      : '<li><strong>사람의 확인이 필요합니다.</strong><span class="issue-detail">수정할 결함은 찾지 못했지만 통과로 처리하지 않았습니다. 이유는 전체 리포트의 판정 보류 항목에 있습니다.</span></li>';
  } else {
    listEl.innerHTML = issues.slice(0, 6).map(({ index, severity, plain }) => `
      <li>
        <div class="issue-line">
          <span class="sev-pill sev-${severity}">${index} ${sevKo[severity]}</span>
          <strong>${escapeHtml(plain.text)}</strong>
        </div>
        <span class="issue-detail">${escapeHtml(plain.basis)} ${escapeHtml(plain.expected)}${plain.actual ? ` → 화면 ${escapeHtml(plain.actual)}` : ''} (너비 ${escapeHtml(plain.widths)})</span>
      </li>`).join('');
    if (issues.length > 6) listEl.insertAdjacentHTML('beforeend', `<li><span class="issue-detail">나머지 ${issues.length - 6}건은 전체 리포트에 있습니다.</span></li>`);
  }

  $('#res-prompt').textContent = aiFixPrompt || '';

}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function runAudit(event) {
  if (event) event.preventDefault();
  clearError();

  const figmaUrl = $('#figma-url').value.trim();
  const targetUrl = $('#target-url').value.trim();
  const requirementsText = $('#requirements-text').value;
  const figmaToken = $('#figma-token').value.trim();
  const tolerancePreset = $('input[name="tolerance"]:checked')?.value || 'standard';
  const viewports = $$('input[name="vp"]:checked').map((el) => Number(el.value));

  if (!figmaUrl) return showError('피그마 URL 또는 데모 시안을 입력해 주세요.');
  if (!targetUrl || !/^https?:\/\//.test(targetUrl)) return showError('구현 화면 URL을 http:// 또는 https:// 형식으로 입력해 주세요.');
  if (viewports.length === 0) return showError('최소 1개 이상의 검사 해상도를 선택해 주세요.');

  const btn = $('#btn-run-audit');
  btn.disabled = true;
  $('#result-empty').hidden = true;
  $('#result-ready').hidden = true;
  $('#result-loading').hidden = false;

  try {
    const res = await fetch('/api/audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ figmaUrl, figmaToken, targetUrl, requirementsText, tolerancePreset, viewports })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || '검수 실행 중 오류가 발생했습니다.');
    }
    state.lastResult = data;
    renderSummary(data);
  } catch (err) {
    $('#result-loading').hidden = true;
    $('#result-empty').hidden = Boolean(state.lastResult);
    $('#result-ready').hidden = !state.lastResult;
    showError(err.message);
  } finally {
    btn.disabled = false;
  }
}

async function copyText(text, btn) {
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
  const orig = btn.textContent;
  btn.textContent = '복사 완료';
  setTimeout(() => { btn.textContent = orig; }, 1600);
}

function openDialog(dialogEl, triggerEl) {
  state.lastTrigger = triggerEl || document.activeElement;
  dialogEl.showModal();
}

function bindDialogFocusRestore(dialogEl) {
  dialogEl.addEventListener('close', () => {
    if (state.lastTrigger && typeof state.lastTrigger.focus === 'function') {
      state.lastTrigger.focus();
    }
  });
}

// Navigation bindings
$$('.rail-btn[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => goTo(btn.dataset.view));
});
window.addEventListener('hashchange', showRoute);

$('#demo-select').addEventListener('change', (e) => {
  if (e.target.value === 'custom') {
    $('#figma-url').value = '';
    $('#figma-url').focus();
  } else {
    applyDemo(e.target.value);
  }
});

$('#btn-load-demo').addEventListener('click', () => applyDemo('demo://commerce-detail'));
$('#btn-quick-demo').addEventListener('click', () => {
  applyDemo('demo://commerce-detail');
  runAudit();
});

// Korean IME-safe Enter guard (DESIGN.md §5)
$('#audit-form').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) {
    event.preventDefault();
    return;
  }
});
$('#audit-form').addEventListener('submit', runAudit);

$('#btn-open-full-report').addEventListener('click', () => goTo(`report/${state.lastResult.id}`));
$('#btn-back-audit').addEventListener('click', () => goTo('audit'));
$('#btn-goto-audit').addEventListener('click', () => goTo('audit'));
$('#btn-print-report').addEventListener('click', () => {
  const frame = $('#report-frame');
  if (frame.contentWindow) frame.contentWindow.print();
});

$('#btn-copy-fix').addEventListener('click', (e) => {
  if (state.lastResult?.aiFixPrompt) copyText(state.lastResult.aiFixPrompt, e.currentTarget);
});

// Beta dialog
const betaDialog = $('#beta-dialog');
bindDialogFocusRestore(betaDialog);
$('#btn-open-beta').addEventListener('click', (e) => {
  $('#beta-status').textContent = '';
  openDialog(betaDialog, e.currentTarget);
});
$('#close-beta-dialog').addEventListener('click', () => betaDialog.close());
$('#cancel-beta-dialog').addEventListener('click', () => betaDialog.close());

$('#beta-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#beta-email').value.trim();
  const teamType = $('#beta-team').value;
  const note = $('#beta-note').value.trim();
  const statusEl = $('#beta-status');
  try {
    const res = await fetch('/api/beta-signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, teamType, note })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || '저장에 실패했습니다.');
    statusEl.textContent = data.message;
    $('#beta-form').reset();
  } catch (err) {
    statusEl.textContent = err.message;
  }
});

// MCP dialog
const mcpDialog = $('#mcp-dialog');
bindDialogFocusRestore(mcpDialog);
$('#open-mcp-dialog').addEventListener('click', (e) => openDialog(mcpDialog, e.currentTarget));
$('#close-mcp-dialog').addEventListener('click', () => mcpDialog.close());
$('#ok-mcp-dialog').addEventListener('click', () => mcpDialog.close());
$('#copy-mcp-snippet').addEventListener('click', (e) => {
  copyText($('#mcp-config-snippet').textContent, e.currentTarget);
});

loadDemos();
showRoute();
offerLastReport();
