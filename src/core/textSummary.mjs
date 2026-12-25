/** 터미널에서 바로 읽는 검수 요약. HTML을 열지 않아도 무엇이 틀렸는지 알 수 있게 결함마다 한 줄씩 적습니다. */
import { comparisonLine, SEVERITIES } from './plain.mjs';

const TITLES = {
  fail: (s) => `고칠 결함 ${s.totalIssues}건 (치명 ${s.criticalCount} · 주요 ${s.majorCount} · 참고 ${s.minorCount})`,
  review: () => '고칠 결함은 없지만 사람의 확인이 필요합니다',
  pass: () => '비교한 항목이 모두 통과했습니다'
};

export function renderTextSummary({ meta, summary, issues, undetermined, comparison }, reportPath) {
  const lines = [`${meta.specName}: ${TITLES[summary.verdict](summary)}`, ''];
  for (const { index, severity, plain, selector, requirement } of issues) {
    lines.push(
      `${String(index).padStart(3)}. [${SEVERITIES[severity].label}] ${plain.text}`,
      `     ${comparisonLine(plain)} · 너비 ${plain.widths}${requirement ? '' : ` · ${selector}`}`
    );
  }
  if (issues.length > 0) lines.push('');
  if (undetermined.length > 0) {
    lines.push(`판정 보류 ${undetermined.length}건`, ...undetermined.map((u) => `   - ${u.label} · ${u.propertyLabel}: ${u.reason}`), '');
  }
  if (comparison) lines.push(`이전 검수와 비교: 해결 ${comparison.resolved.length}건 · 남음 ${comparison.remainingCount}건 · 새로 생김 ${comparison.newIndexes.length}건`);
  lines.push(...meta.notices);
  lines.push(`작은 차이라서 제외 ${summary.filteredNoiseCount}건 · 허용오차 ${meta.toleranceLabel}`, `리포트: ${reportPath}`);
  return lines.join('\n');
}
