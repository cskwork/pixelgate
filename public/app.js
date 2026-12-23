const state = {
  demos: [],
  lastResult: null,
  lastTrigger: null
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function switchView(viewName) {
  $$('.view-panel').forEach((panel) => {
    panel.hidden = panel.dataset.panel !== viewName;
  });
  $$('.rail-btn[data-view]').forEach((btn) => {
    if (btn.dataset.view === viewName) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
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
    <div class="stat"><span class="stat-k">통과율</span><span class="stat-v">${summary.passRate}%</span></div>
    <div class="stat"><span class="stat-k">수정 필요</span><span class="stat-v ${summary.totalIssues ? 'danger' : ''}">${summary.totalIssues}건 (치명 ${summary.criticalCount})</span></div>
    <div class="stat"><span class="stat-k">제외한 1px 오탐</span><span class="stat-v">${summary.filteredNoiseCount}건</span></div>
    <div class="stat"><span class="stat-k">판정 보류</span><span class="stat-v">${summary.undeterminedCount}건</span></div>
    <div class="stat"><span class="stat-k">동작 통과</span><span class="stat-v">${summary.behaviorPassedCount}/${summary.behaviorTotalCount}</span></div>
  `;

  const sevKo = { critical: '치명', major: '주요', minor: '참고' };
  const listEl = $('#res-issues');
  if (!issues || issues.length === 0) {
    listEl.innerHTML = summary.verdict === 'pass'
      ? '<li><strong>비교한 항목이 모두 통과했습니다.</strong></li>'
      : '<li><strong>사람의 확인이 필요합니다.</strong><span class="issue-detail">수정할 결함은 찾지 못했지만 통과로 처리하지 않았습니다. 이유는 전체 리포트의 판정 보류 항목에 있습니다.</span></li>';
  } else {
    listEl.innerHTML = issues.slice(0, 6).map((item) => `
      <li>
        <div class="issue-line">
          <span class="sev-pill sev-${item.severity}">${sevKo[item.severity] || '참고'}</span>
          <strong>#${item.index} ${escapeHtml(item.label)}</strong>
        </div>
        <span class="issue-detail">기준 ${escapeHtml(item.expected)} → 실측 ${escapeHtml(item.actual)} (${escapeHtml(item.viewports.join(', '))})</span>
      </li>`).join('');
    if (issues.length > 6) listEl.insertAdjacentHTML('beforeend', `<li><span class="issue-detail">나머지 ${issues.length - 6}건은 전체 리포트에 있습니다.</span></li>`);
  }

  $('#res-prompt').textContent = aiFixPrompt || '';

  // 리포트 탭 동기화
  $('#report-empty').hidden = true;
  const frame = $('#report-frame');
  frame.src = reportUrl;
  frame.hidden = false;
  $('#btn-print-report').disabled = false;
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
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});
$('.brand-mark').addEventListener('click', (e) => {
  e.preventDefault();
  switchView('audit');
});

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

$('#btn-open-full-report').addEventListener('click', () => switchView('report'));
$('#btn-back-audit').addEventListener('click', () => switchView('audit'));
$('#btn-goto-audit').addEventListener('click', () => switchView('audit'));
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
