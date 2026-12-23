import { initPlayground } from './playground.js';

const ISSUE_BASE = 'https://github.com/cskwork/pixelgate/issues/new';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

initPlayground($('#playground'));

let lastTrigger = null;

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

$('#btn-copy-sample-prompt')?.addEventListener('click', (e) => {
  copyText($('#sample-prompt-code').textContent, e.currentTarget);
});

$$('[data-copy-target]').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    const target = document.getElementById(btn.dataset.copyTarget);
    if (target) copyText(target.textContent, e.currentTarget);
  });
});

const betaDialog = $('#beta-dialog');
const betaStatus = $('#beta-status');

function openBetaDialog(planValue, trigger) {
  lastTrigger = trigger || document.activeElement;
  if (planValue) {
    $('#beta-plan').value = planValue;
  }
  betaStatus.hidden = true;
  betaStatus.classList.remove('is-error');
  betaStatus.textContent = '';
  betaDialog.showModal();
}

$$('[data-open-beta]').forEach((btn) => {
  btn.addEventListener('click', () => openBetaDialog(btn.dataset.openBeta, btn));
});

$('#close-beta-dialog')?.addEventListener('click', () => betaDialog.close());
betaDialog?.addEventListener('close', () => {
  if (lastTrigger && typeof lastTrigger.focus === 'function') lastTrigger.focus();
});

function buildBetaSummary() {
  const plan = $('#beta-plan').value;
  const teamType = $('#beta-team').value;
  const orgName = $('#beta-org').value.trim();
  const needs = $('#beta-needs').value.trim();
  return { plan, teamType, orgName, needs };
}

$('#copy-beta-summary')?.addEventListener('click', (e) => {
  const { plan, teamType, orgName, needs } = buildBetaSummary();
  const summary = [
    '[픽셀게이트 유료 베타 · 무료 진단 신청]',
    `희망 플랜: ${plan}`,
    `팀 형태: ${teamType}`,
    `팀/닉네임: ${orgName || '(미입력)'}`,
    `검수 항목: ${needs || '(미입력)'}`
  ].join('\n');
  copyText(summary, e.currentTarget);
});

$('#beta-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const { plan, teamType, orgName, needs } = buildBetaSummary();

  const params = new URLSearchParams({
    template: 'paid-beta.yml',
    title: `[베타 신청] ${teamType} - ${plan.split(' ')[0]}`,
    plan,
    team_type: teamType,
    ...(orgName ? { org_name: orgName } : {}),
    needs: needs || '반응형 4개 해상도 및 납품 리포트 자동화'
  });
  const issueUrl = `${ISSUE_BASE}?${params.toString()}`;

  betaStatus.hidden = false;
  betaStatus.classList.remove('is-error');
  betaStatus.innerHTML = '';
  const msg = document.createTextNode('공개 접수 링크가 준비되었습니다(GitHub 댓글로 1차 회신). 새 탭이 열리지 않으면 ');
  const link = document.createElement('a');
  link.href = issueUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = '여기를 눌러 GitHub 신청을 완료해 주세요.';
  betaStatus.append(msg, link);

  window.open(issueUrl, '_blank', 'noopener,noreferrer');
});
