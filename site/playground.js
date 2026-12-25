/**
 * 체험판. 데모 화면(iframe)의 구현값을 바꾸면 로컬 도구와 같은 실측·판정 코드로 바로 다시 검수합니다.
 */
import { DEMO_SPECS } from './engine/demoSpecs.js';
import { createProbe } from './engine/probe.js';
import { comparisonLine, SEVERITIES } from './engine/plain.js';
import { judgeNodes, judgeViewport, mergeIssues, TOLERANCE_PRESETS } from './engine/rules.js';

const PIN_SPACE = 26;
const FRAME_HEIGHT = { 375: 960, 768: 960, 1280: 580 };
/** 좁은 화면에서는 1280px 화면을 통째로 줄이면 읽을 수 없으므로 상품 정보 부분만 크게 보여 줍니다. */
const NARROW_STAGE = 600;
const CROP = { x: 604, y: 84, width: 536, height: 358, pins: PIN_SPACE * 2 };
/** 접어 둔 목록에서 먼저 보여 줄 항목 수 */
const PREVIEW_COUNT = 3;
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
    const cropped = width === 1280 && stage.clientWidth < NARROW_STAGE;
    root.classList.toggle('is-cropped', cropped);
    if (cropped) return placeCanvas({ ...CROP, screenWidth: width, scale: (stage.clientWidth - CROP.pins) / CROP.width, left: CROP.pins });
    const height = FRAME_HEIGHT[width];
    // 좁은 화면에서도 번호가 글자를 가리지 않도록 화면 왼쪽에 번호 자리를 남깁니다.
    const scale = Math.min(1, (stage.clientWidth - PIN_SPACE) / width, 620 / height);
    const left = Math.max(PIN_SPACE, (stage.clientWidth - width * scale) / 2);
    return placeCanvas({ x: 0, y: 0, height, screenWidth: width, scale, left });
  }

  /** 화면의 (x, y)가 무대의 (left, 0)에 오게 놓습니다. */
  function placeCanvas({ x, y, height, screenWidth, scale, left }) {
    const start = left - x * scale;
    Object.assign(canvas.style, {
      width: `${screenWidth}px`,
      height: `${FRAME_HEIGHT[screenWidth]}px`,
      marginInlineStart: `${start}px`,
      transform: `scale(${scale}) translateY(${-y}px)`
    });
    stage.style.blockSize = `${height * scale}px`;
    canvas.style.setProperty('--pin-scale', String(1 / scale));
    canvas.style.setProperty('--pin-min', `${-start / scale}px`);
  }

  function row(tone, tag, title, detail) {
    return node('li', '', node('span', `tag tag-${tone}`, tag), node('div', '', node('strong', '', title), node('span', '', detail)));
  }

  function render({ issues, filteredNoise, passedSpecs }) {
    $('#pg-verdict').textContent = issues.length > 0 ? `고칠 결함 ${issues.length}건` : '고칠 결함이 없습니다';
    $('#pg-verdict').dataset.verdict = issues.length > 0 ? 'fail' : 'pass';
    $('#pg-counts').textContent = `작은 차이라서 제외 ${filteredNoise.length}건, 시안과 일치 ${passedSpecs.length}건`;
    list.replaceChildren(
      ...issues.map((i) => row(i.severity, `${i.index} ${SEVERITIES[i.severity].label}`, i.plain.text, comparisonLine(i.plain))),
      ...filteredNoise.map((n) => row('noise', '제외', `${n.label} · ${n.propertyLabel}`, `시안 ${n.expected}, 화면 ${n.actual}`))
    );
    updateMore();
    renderPins(issues.filter((i) => i.pin));
  }

  function updateMore() {
    const more = $('#pg-more');
    const open = root.classList.contains('is-list-open');
    more.hidden = list.children.length <= PREVIEW_COUNT;
    more.textContent = open ? '목록 접기' : `결과 ${list.children.length}개 모두 보기`;
    more.setAttribute('aria-expanded', String(open));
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
    $('#pg-scope-width').textContent = `${width}px`;
    $('#pg-font-tolerance').textContent = `±${TOLERANCE_PRESETS[picked('pg-tolerance')].fontPx}px`;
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
  $('#pg-more').addEventListener('click', () => {
    root.classList.toggle('is-list-open');
    updateMore();
  });
  $('#pg-reference-image').src = DEMO_SPECS['commerce-detail'].referenceImageDataUrl;
  $('#pg-scope').hidden = false;
  new ResizeObserver(schedule).observe(stage);
  frame.addEventListener('load', schedule);
  applyPreset('broken');
}
