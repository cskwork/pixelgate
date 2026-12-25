// src/core/plain.mjs 사본입니다. 직접 고치지 말고 npm run build:site 를 실행하세요.
/**
 * 결함을 코드를 모르는 사람도 읽을 수 있는 문장으로 옮깁니다. 선택자와 CSS 값은 넣지 않습니다.
 * 리포트, 로컬 화면, CLI, AI 수정 지시서, 사이트 체험판이 같은 문장을 씁니다.
 */

export const SEVERITIES = {
  critical: { label: '치명', order: '먼저 고칠 것', guide: '동작하지 않는 기능, 옆으로 넘치는 화면, 다른 배경색, 6px 이상의 차이, 시안보다 낮아 누르기 어려운 버튼' },
  major: { label: '주요', order: '다음에 고칠 것', guide: '3px 이상의 차이, 다른 글자 색, 보이지 않는 문구, 단어를 중간에서 자르는 설정, 높이가 24px보다 낮은 버튼' },
  minor: { label: '참고', order: '여유 있을 때 고칠 것', guide: '3px 미만의 차이, 글자 굵기, 권장보다 조금 낮은 버튼, 일부 너비에서만 잘리는 단어' }
};

/** [잰 것, 시안보다 클 때, 시안보다 작을 때] */
const SIZES = {
  fontSize: ['글자', '큽니다', '작습니다'],
  height: ['높이', '높습니다', '낮습니다'],
  borderRadius: ['모서리', '더 둥급니다', '덜 둥급니다'],
  gap: ['요소 사이 간격', '넓습니다', '좁습니다'],
  marginTop: ['위쪽 여백', '넓습니다', '좁습니다'],
  paddingTop: ['안쪽 위 여백', '넓습니다', '좁습니다']
};

const COLORS = { color: '글자 색', backgroundColor: '배경색' };
const px = (text) => Number.parseFloat(text);
const round1 = (n) => Math.round(n * 10) / 10;
const particle = (word) => ((word.charCodeAt(word.length - 1) - 0xac00) % 28 > 0 ? '이' : '가');

function sentenceFor(issue) {
  const { label, property, expected, actual } = issue;
  if (issue.requirement) return actual;
  if (property === 'overflow-x') return `${issue.viewport} 너비에서 화면이 옆으로 ${px(actual)}px 넘칩니다.`;
  if (property === 'presence') return `${label} 요소가 화면에 보이지 않습니다.`;
  if (property === 'minHeight') return `"${issue.elementText}"의 누르는 영역이 권장 높이보다 ${px(String(expected).replace(/^\D+/, '')) - px(actual)}px 낮습니다.`;
  if (property === 'wordBreak') {
    const name = issue.elementText ? `"${issue.elementText}"` : label;
    if (!issue.brokenWord) return `${name}의 단어가 줄 끝에서 중간에 잘릴 수 있습니다.`;
    const word = issue.brokenWord.replace(' / ', '');
    const subject = `"${word}"${particle(word)} ${issue.brokenAt ? `${issue.brokenAt} 너비에서 ` : ''}두 줄로 나뉩니다.`;
    return issue.elementText === word ? `단어 ${subject}` : `${name}의 단어 ${subject}`;
  }
  if (COLORS[property]) return `${label}의 ${COLORS[property]}이 시안과 다릅니다.`;
  if (property === 'fontWeight') return `${label}의 글자가 시안보다 ${px(actual) > px(expected) ? '굵습니다' : '가늡니다'}.`;
  const diff = round1(px(actual) - px(expected));
  if (!SIZES[property] || !diff) return `${label}의 ${issue.propertyLabel} 값이 시안과 다릅니다.`;
  const [name, more, less] = SIZES[property];
  return `${label}의 ${name}${particle(name)} 시안보다 ${Math.abs(diff)}px ${diff > 0 ? more : less}.`;
}

function valuesFor({ property, expected, actual, brokenWord }) {
  if (property === 'overflow-x') return ['넘침 없음', `${px(actual)}px 넘침`];
  if (property === 'minHeight') return [`${px(String(expected).replace(/^\D+/, ''))}px 이상`, actual];
  if (property === 'wordBreak') return ['단어 단위로 줄바꿈', brokenWord ? `"${brokenWord}"에서 줄바꿈` : '글자 단위로 줄바꿈'];
  return [expected, actual];
}

/** 단어를 자르는 설정만 있고 실제로는 끊기지 않은 너비를 끊긴 너비와 섞어 적지 않습니다. */
function widthsFor({ viewports = [], brokenViewports }) {
  const list = (items) => [...items].sort((a, b) => px(a) - px(b)).join(', ');
  const settingOnly = brokenViewports ? viewports.filter((v) => !brokenViewports.includes(v)) : [];
  return settingOnly.length > 0
    ? `${list(brokenViewports)}에서 끊김, ${list(settingOnly)}에는 자르는 설정만 있음`
    : list(viewports);
}

/**
 * basis는 무엇과 비교했는지입니다. 동작 결함은 문장에 실제 결과가 이미 있으므로 actual이 null입니다.
 * limit은 적용한 허용오차입니다. 글자 크기에는 다른 치수의 절반을 쓰므로 어느 기준인지 함께 적습니다.
 */
export function describeIssue(issue) {
  const text = sentenceFor(issue);
  const widths = widthsFor(issue);
  if (issue.requirement) return { text, widths, basis: '요구사항', expected: issue.requirement, actual: null, limit: null };
  const [expected, actual] = valuesFor(issue);
  return {
    text,
    widths,
    basis: issue.nodeId ? '시안' : '기준',
    expected,
    actual,
    limit: issue.limitPx ? `${issue.property === 'fontSize' ? '글자 크기 ' : ''}허용오차 ±${issue.limitPx}px` : null
  };
}

/** 리포트 요약, CLI, 체험판에서 쓰는 한 줄 비교값입니다. */
export function comparisonLine({ basis, expected, actual, limit }) {
  return [`${basis} ${expected}`, actual && `화면 ${actual}`, limit].filter(Boolean).join(', ');
}
