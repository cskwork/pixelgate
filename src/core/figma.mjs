/**
 * 시안을 불러옵니다. 토큰과 시안 데이터는 중계 서버 없이 이 PC와 api.figma.com 사이에서만 오갑니다.
 */
import { DEMO_SPECS } from './demoSpecs.mjs';
import { designViewport, flattenFigmaFrame, parseFigmaUrl } from './figmaSpec.mjs';

export { DEMO_SPECS, parseFigmaUrl };

const API = 'https://api.figma.com/v1';
const TIMEOUT_MS = 30000;

const STATUS_HELP = {
  403: '토큰이 만료되었거나 이 파일을 볼 권한이 없습니다. 토큰과 파일 공유 설정을 확인해 주세요.',
  404: '파일을 찾지 못했습니다. 주소와 토큰 계정의 접근 권한을 확인해 주세요.',
  429: '요청이 너무 많아 Figma가 잠시 막았습니다. 1분 뒤에 다시 시도해 주세요.'
};

async function figmaGet(path, token, signal) {
  const signals = [AbortSignal.timeout(TIMEOUT_MS), ...(signal ? [signal] : [])];
  let res;
  try {
    res = await fetch(`${API}${path}`, { headers: { 'X-Figma-Token': token }, signal: AbortSignal.any(signals) });
  } catch (cause) {
    signal?.throwIfAborted();
    throw new Error('Figma에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.', { cause });
  }
  if (!res.ok) {
    throw new Error(`Figma API 오류(${res.status}): ${STATUS_HELP[res.status] || '잠시 뒤에 다시 시도해 주세요.'}`);
  }
  return res.json();
}

/** 있으면 좋은 정보입니다. 실패해도 치수 검수는 계속하고 무엇이 빠졌는지 알립니다. */
async function optional(load, notices, message) {
  try {
    return await load();
  } catch {
    notices.push(message);
    return null;
  }
}

async function loadReferenceImage(fileKey, nodeId, token, signal) {
  const query = `/images/${fileKey}?ids=${encodeURIComponent(nodeId)}&format=png&scale=2`;
  const url = (await figmaGet(query, token, signal)).images?.[nodeId];
  if (!url) return null;
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`image ${res.status}`);
  return `data:image/png;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
}

async function loadFrame({ fileKey, nodeId }, token, signal) {
  if (nodeId) {
    const json = await figmaGet(`/files/${fileKey}/nodes?ids=${encodeURIComponent(nodeId)}`, token, signal);
    return { docName: json.name, frame: json.nodes?.[nodeId]?.document };
  }
  // 파일 전체 대신 첫 프레임의 위치만 먼저 찾고, 그 프레임의 내용을 끝까지 읽습니다.
  const outline = await figmaGet(`/files/${fileKey}?depth=2`, token, signal);
  const first = outline.document?.children?.[0]?.children?.[0];
  if (!first) return { docName: outline.name, frame: null };
  return loadFrame({ fileKey, nodeId: first.id }, token, signal);
}

export async function loadDesignSpec({ figmaUrl, figmaToken, signal }) {
  const parsed = parseFigmaUrl(figmaUrl);
  if (!parsed) {
    throw new Error('올바른 피그마 URL(https://www.figma.com/design/...) 또는 데모 주소(demo://commerce-detail)를 입력해 주세요.');
  }

  if (parsed.isDemo) {
    const spec = Object.hasOwn(DEMO_SPECS, parsed.demoId) ? DEMO_SPECS[parsed.demoId] : null;
    if (!spec) throw new Error(`알 수 없는 데모 시안입니다: ${parsed.demoId}`);
    return { ...spec, mode: 'demo', viewport: null, notices: [], skippedCount: 0 };
  }

  const token = (figmaToken || process.env.FIGMA_TOKEN || '').trim();
  if (!token) {
    throw new Error('피그마 실파일 검수에는 로컬 Personal Access Token(FIGMA_TOKEN)이 필요합니다. 토큰 없이 테스트하려면 데모 시안을 선택해 주세요.');
  }

  const { docName, frame } = await loadFrame(parsed, token, signal);
  if (!frame) {
    throw new Error('피그마에서 대상 프레임을 찾지 못했습니다. URL에 node-id가 포함되어 있는지 확인해 주세요.');
  }

  const notices = [];
  const { nodes, skippedCount } = flattenFigmaFrame(frame);
  if (skippedCount > 0) notices.push(`시안 항목이 많아 앞의 ${nodes.length}개만 비교했습니다. 더 작은 프레임의 링크로 나눠 검수해 주세요.`);

  const referenceImageDataUrl = await optional(
    () => loadReferenceImage(parsed.fileKey, frame.id, token, signal),
    notices,
    '시안 이미지를 받지 못해 치수와 색상만 비교했습니다.'
  );
  const comments = await optional(
    () => figmaGet(`/files/${parsed.fileKey}/comments`, token, signal),
    notices,
    '피그마 댓글을 읽을 권한이 없어 댓글 요구사항은 검수하지 않았습니다.'
  );

  return {
    id: `${parsed.fileKey}-${parsed.nodeId || 'root'}`,
    name: `${docName || `Figma ${parsed.fileKey}`} / ${frame.name || '선택 프레임'}`,
    sourceUrl: parsed.url,
    mode: 'figma-api',
    viewport: designViewport(frame),
    referenceImageDataUrl,
    referenceWidth: Math.round(frame.absoluteBoundingBox?.width || 0) || null,
    figmaComments: (comments?.comments || [])
      .filter((c) => !c.resolved_at && c.message?.trim())
      .map((c) => c.message.trim()),
    nodes,
    notices,
    skippedCount
  };
}
