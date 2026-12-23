/**
 * 재검수 비교 규칙. 이전 결과와 이번 결과를 놓고 고쳐진 결함, 남은 결함, 새로 생긴 결함을 가립니다.
 * 이번에 실제로 다시 확인하지 않은 결함은 "해결"이 아니라 "확인 안 함"으로 남깁니다.
 */

import { TARGET_COMFORTABLE } from './rules.mjs';

const VIEWPORT_CATEGORIES = new Set(['반응형 레이아웃 깨짐', '접근성·터치 타깃', '한글 타이포그래피']);

export function issueKey(issue) {
  // 줄바꿈 결함은 시안 항목에서도 해상도 검사에서도 나오므로 요소 하나로 봅니다.
  if (issue.property === 'wordBreak') return `page|wordBreak|${issue.selector}`;
  if (issue.nodeId) return `node|${issue.nodeId}|${issue.property}`;
  if (issue.requirement) return `behavior|${issue.requirement}`;
  const perViewport = issue.property === 'overflow-x' ? `|${issue.viewport}` : '';
  return `page|${issue.property}|${issue.selector}${perViewport}`;
}

function wasCheckedAgain(issue, current) {
  const everyWidthAgain = (widths) => widths.every((v) => current.meta.viewports.includes(Number.parseInt(v, 10)));
  if (issue.nodeId) {
    const same = (x) => x.nodeId === issue.nodeId;
    const measured = [...current.passedSpecs, ...current.filteredNoise, ...current.issues]
      .filter((x) => same(x) && x.property !== 'presence');
    if (issue.property === 'presence') return measured.length > 0;
    // 시안 너비는 항상 다시 재므로, 함께 묶인 다른 너비만 확인합니다.
    const otherWidths = (issue.viewports || []).filter((v) => v !== issue.viewport);
    return everyWidthAgain(otherWidths) && measured.some((x) => x.property === issue.property);
  }
  if (issue.requirement) {
    return current.behaviorResults.some((b) => b.raw === issue.requirement && b.status !== 'inconclusive');
  }
  if (VIEWPORT_CATEGORIES.has(issue.category)) {
    // 44px보다 낮은 시안 높이 결함은 터치 크기 결함을 대신하므로, 목록에 없어도 고쳐진 것이 아닙니다.
    const coveredByHeight = issue.property === 'minHeight'
      && current.issues.some((x) => x.property === 'height' && x.selector === issue.selector
        && Number.parseFloat(x.actual) < TARGET_COMFORTABLE);
    return !coveredByHeight && everyWidthAgain(issue.viewports || [issue.viewport]);
  }
  return false;
}

/** 시안, 대상 화면, 허용오차가 모두 같을 때만 결과를 직접 비교할 수 있습니다. */
export function isComparable(previous, current) {
  return ['figmaUrl', 'targetUrl', 'tolerancePreset'].every((k) => previous.meta[k] === current.meta[k]);
}

export function compareAudits(previous, current) {
  const before = new Map(previous.issues.map((i) => [issueKey(i), i]));
  const now = new Set(current.issues.map(issueKey));
  const gone = previous.issues.filter((i) => !now.has(issueKey(i)));
  const brief = ({ label, severity, propertyLabel, expected, actual }) => ({
    label, severity, propertyLabel, expected, actual
  });
  return {
    previousId: previous.id || null,
    previousAuditedAt: previous.meta.auditedAt,
    resolved: gone.filter((i) => wasCheckedAgain(i, current)).map(brief),
    notChecked: gone.filter((i) => !wasCheckedAgain(i, current)).map(brief),
    remainingCount: current.issues.filter((i) => before.has(issueKey(i))).length,
    newIndexes: current.issues.filter((i) => !before.has(issueKey(i))).map((i) => i.index)
  };
}
