/**
 * Figma 노드 트리를 비교 가능한 시안 항목으로 바꾸는 순수 변환입니다.
 */

const MAX_NODES = 120;
const CONTAINER_TYPES = new Set(['COMPONENT', 'INSTANCE', 'FRAME']);
const CONTROL_NAME = /button|btn|cta|버튼|카드|card|header|제목/i;
/** 안쪽 링크와 크기가 다른 영역 이름. 문구로 짝을 짓지 않고 data-qa-id가 있을 때만 비교합니다. */
const CONTAINER_NAME = /header|제목/i;

export function parseFigmaUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('demo://')) {
    return { isDemo: true, demoId: trimmed.replace('demo://', '') };
  }
  try {
    const u = new URL(trimmed);
    if (!/(^|\.)figma\.com$/.test(u.hostname)) return null;
    const match = u.pathname.match(/\/(?:design|file)\/([a-zA-Z0-9]+)/);
    if (!match) return null;
    const nodeId = (u.searchParams.get('node-id') || '').replace(/-/g, ':') || null;
    return { isDemo: false, fileKey: match[1], nodeId, url: trimmed };
  } catch {
    return null;
  }
}

function rgbaToHex({ r = 0, g = 0, b = 0 }) {
  return `#${[r, g, b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** 여러 칠이 겹치면 맨 위(배열의 마지막)가 보입니다. 레이어와 상위 묶음까지 불투명한 단색일 때만 기준색으로 씁니다. */
function solidFill(node) {
  const top = (node.fills || []).filter((f) => f.visible !== false && (f.opacity ?? 1) > 0).at(-1);
  if (top?.type !== 'SOLID') return null;
  const opaque = (top.opacity ?? 1) === 1 && (top.color?.a ?? 1) === 1;
  return opaque ? rgbaToHex(top.color || {}) : null;
}

/** 프레임 안의 문구 전체. 첫 문구만 쓰면 헤더나 버튼 묶음을 그 안의 링크 하나와 비교하게 됩니다. */
function allText(node) {
  if (node.visible === false) return '';
  if (node.type === 'TEXT') return node.characters?.trim() || '';
  return (node.children || []).map(allText).join('');
}

function expectedOf(node, isText, opaque) {
  const expected = {};
  const box = node.absoluteBoundingBox;
  if (isText) {
    if (node.style?.fontSize) expected.fontSize = Math.round(node.style.fontSize * 10) / 10;
    if (node.style?.fontWeight) expected.fontWeight = Number(node.style.fontWeight);
    if (/[가-힣]/.test(node.characters)) expected.wordBreak = 'keep-all';
  } else {
    if (typeof node.cornerRadius === 'number') {
      const limit = box ? Math.min(box.width, box.height) / 2 : Infinity;
      expected.borderRadius = Math.round(Math.min(node.cornerRadius, limit));
    }
    if (box?.height) expected.height = Math.round(box.height);
    const visibleChildren = (node.children || []).filter((c) => c.visible !== false);
    // 자식이 하나뿐이면 itemSpacing이 화면에 나타나지 않습니다. 양끝 정렬도 간격이 너비에 따라 바뀝니다.
    if (node.itemSpacing > 0 && visibleChildren.length > 1 && node.primaryAxisAlignItems !== 'SPACE_BETWEEN') {
      expected.gap = Math.round(node.itemSpacing);
    }
  }
  const fill = opaque ? solidFill(node) : null;
  if (fill) expected[isText ? 'color' : 'backgroundColor'] = fill;
  return expected;
}

/** 시안 프레임 안에서의 중심 좌표와 너비. 같은 문구가 여러 번 나올 때 짝을 고르는 데 씁니다. */
function centerInFrame(node, frame) {
  const a = node.absoluteBoundingBox;
  const f = frame.absoluteBoundingBox;
  if (!a || !f?.width) return null;
  return { x: a.x - f.x + a.width / 2, y: a.y - f.y + a.height / 2, width: a.width, frameWidth: f.width };
}

/** 한 번에 비교할 수 있는 수를 넘은 항목은 skippedCount로 돌려줍니다. */
export function flattenFigmaFrame(frame) {
  const nodes = [];
  let skippedCount = 0;

  function visit(node, depth, parentOpaque) {
    if (!node || node.visible === false) return;
    const opaque = parentOpaque && (node.opacity ?? 1) === 1;
    const isText = node.type === 'TEXT' && Boolean(node.characters?.trim());
    const isControl = depth > 0 && CONTAINER_TYPES.has(node.type) && CONTROL_NAME.test(node.name || '');
    if (isText || isControl) {
      const expected = expectedOf(node, isText, opaque);
      if (Object.keys(expected).length > 0) {
        if (nodes.length >= MAX_NODES) skippedCount += 1;
        else nodes.push({
          id: node.id,
          label: node.name || node.characters?.slice(0, 20) || node.id,
          textMatch: isText ? node.characters.trim() : null,
          innerText: isControl && !CONTAINER_NAME.test(node.name) ? allText(node) || null : null,
          box: centerInFrame(node, frame),
          selector: null,
          token: node.name || `figma/${node.id}`,
          expected
        });
      }
    }
    for (const child of node.children || []) visit(child, depth + 1, opaque);
  }

  visit(frame, 0, true);
  return { nodes, skippedCount };
}

/** 시안 프레임 너비가 화면 너비로 볼 만하면 그 너비에서 치수를 비교합니다. */
export function designViewport(frame) {
  const width = Math.round(frame.absoluteBoundingBox?.width || 0);
  return width >= 320 && width <= 1920 ? { width, height: width < 768 ? 812 : 800 } : null;
}
