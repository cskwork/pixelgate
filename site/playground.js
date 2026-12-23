/**
 * 체험판. 데모 화면(iframe)의 구현값을 바꾸면 로컬 도구와 같은 실측·판정 코드로 바로 다시 검수합니다.
 */
import { DEMO_SPECS } from './engine/demoSpecs.js';
import { createProbe } from './engine/probe.js';
import { judgeNodes, judgeViewport, mergeIssues, TOLERANCE_PRESETS } from './engine/rules.js';

const PIN_SPACE = 26;
const FRAME_HEIGHT = { 375: 960, 768: 960, 1280: 580 };
const SEVERITY = { critical: '치명', major: '주요', minor: '참고' };
const PRESETS = {
  broken: { title: 28, height: 47, gap: 4, color: '#6D28D9', fixed: false },
  repaired: { title: 24, height: 48, gap: 12, color: '#0066CC', fixed: true }
};

/** 조절 막대로 바꾸지 않는 나머지 결함(줄바꿈, 쿠폰 버튼, 수량 입력란, 사진 너비)의 수정본입니다. */
const REPAIRS = `
  body, [data-qa-id="product-title"] { word-break: keep-all !important; }
  [data-qa-id="btn-coupon"] { height: 44px !important; }
  .qty-box input { height: 44px !important; }
  .photo { width: 100% !important; }`;

export function initPlayground(root) {
  const $ = (sel) => root.querySelector(sel);
  const frame = $('#pg-frame');
  const stage = $('#pg-stage');
  const canvas = $('#pg-canvas');
  const pins = $('#pg-pins');
  const list = $('#pg-list');
  let fixed = PRESETS.broken.fixed;
  let queued = 0;

  const picked = (name) => $(`input[name="${name}"]:checked`).value;

  function node(tag, className, ...children) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.append(...children);
    return el;
  }

  function applyValues(doc) {
    let style = doc.getElementById('pg-overrides');
    if (!style) {
      style = doc.createElement('style');
      style.id = 'pg-overrides';
      doc.head.append(style);
    }
    style.textContent = `
      [data-qa-id="product-title"] { font-size: ${$('#pg-title').value}px !important; }
      [data-qa-id="btn-buy"] { height: ${$('#pg-height').value}px !important; background: ${picked('pg-color')} !important; }
      [data-qa-id="cta-group"] { gap: ${$('#pg-gap').value}px !important; }
      ${fixed ? REPAIRS : ''}`;
    for (const id of ['pg-title', 'pg-height', 'pg-gap']) $(`output[for="${id}"]`).textContent = `${$(`#${id}`).value}px`;
  }

  function fitStage(width) {
    const height = FRAME_HEIGHT[width];
    // 좁은 화면에서도 번호가 글자를 가리지 않도록 화면 왼쪽에 번호 자리를 남깁니다.
    const scale = Math.min(1, (stage.clientWidth - PIN_SPACE) / width, 620 / height);
    const left = Math.max(PIN_SPACE, (stage.clientWidth - width * scale) / 2);
    Object.assign(canvas.style, { width: `${width}px`, height: `${height}px`, transform: `scale(${scale})` });
    canvas.style.marginInlineStart = `${left}px`;
    stage.style.blockSize = `${height * scale}px`;
    canvas.style.setProperty('--pin-scale', String(1 / scale));
    canvas.style.setProperty('--pin-min', `${-left / scale}px`);
  }

  function row(tone, tag, title, detail) {
    return node('li', '', node('span', `tag tag-${tone}`, tag), node('div', '', node('strong', '', title), node('span', '', detail)));
  }

  function render({ issues, filteredNoise, passedSpecs }) {
    $('#pg-verdict').textContent = issues.length > 0 ? `수정할 결함 ${issues.length}건` : '수정할 결함이 없습니다';
    $('#pg-verdict').dataset.verdict = issues.length > 0 ? 'fail' : 'pass';
    $('#pg-counts').textContent = `허용오차로 제외 ${filteredNoise.length}건, 시안과 정확히 일치 ${passedSpecs.length}건`;
    list.replaceChildren(
      ...issues.map((i) => row(i.severity, `${i.index} ${SEVERITY[i.severity]}`, `${i.label} · ${i.propertyLabel}`, `기준 ${i.expected}, 실측 ${i.actual}`)),
      ...filteredNoise.map((n) => row('noise', '제외', `${n.label} · ${n.propertyLabel}`, `기준 ${n.expected}, 실측 ${n.actual}`))
    );
    renderPins(issues.filter((i) => i.pin));
  }

  /** 번호는 글자를 가리지 않게 상자 왼쪽 바깥에 두고, 자리가 없으면 왼쪽 끝에 붙입니다. */
  function renderPins(issues) {
    const spots = new Map();
    for (const issue of issues) {
      const key = `${issue.pin.x}:${issue.pin.y}`;
      spots.set(key, [...(spots.get(key) || []), issue]);
    }
    const boxes = [];
    const numbers = [];
    for (const group of spots.values()) {
      for (const [order, { pin, severity, index }] of group.entries()) {
        const box = node('div', `pg-pin pin-${severity}`);
        Object.assign(box.style, { left: `${pin.x}px`, top: `${pin.y}px`, width: `${pin.width}px`, height: `${pin.height}px` });
        boxes.push(box);
        const number = node('span', `pg-num pin-${severity}`, String(index));
        number.style.left = `calc(max(var(--pin-min), ${pin.x}px - ${group.length * PIN_SPACE}px * var(--pin-scale)) + ${order * PIN_SPACE}px * var(--pin-scale))`;
        number.style.top = `${pin.y}px`;
        numbers.push(number);
      }
    }
    pins.replaceChildren(...boxes, ...numbers);
  }

  function audit() {
    queued = 0;
    const doc = frame.contentDocument;
    if (!doc?.querySelector('[data-qa-id]')) return;
    const width = Number(picked('pg-width'));
    applyValues(doc);
    fitStage(width);
    const probe = createProbe(frame.contentWindow);
    const nodes = judgeNodes(
      probe.measureNodes(DEMO_SPECS['commerce-detail'].nodes),
      TOLERANCE_PRESETS[picked('pg-tolerance')],
      `${width}px`
    );
    const issues = mergeIssues([...nodes.issues, ...judgeViewport(width, probe.measureViewport())]);
    render({ ...nodes, issues });
  }

  const schedule = () => { queued ||= requestAnimationFrame(audit); };

  function applyPreset(name) {
    const preset = PRESETS[name];
    $('#pg-title').value = preset.title;
    $('#pg-height').value = preset.height;
    $('#pg-gap').value = preset.gap;
    $(`input[name="pg-color"][value="${preset.color}"]`).checked = true;
    fixed = preset.fixed;
    schedule();
  }

  root.addEventListener('input', schedule);
  $('#pg-broken').addEventListener('click', () => applyPreset('broken'));
  $('#pg-repaired').addEventListener('click', () => applyPreset('repaired'));
  // 좁은 화면에서는 노트북 화면이 너무 작게 줄어들므로 모바일 너비로 시작합니다.
  if (stage.clientWidth < 600) $('input[name="pg-width"][value="375"]').checked = true;
  new ResizeObserver(schedule).observe(stage);
  frame.addEventListener('load', schedule);
  applyPreset('broken');
}
