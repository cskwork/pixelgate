/**
 * 검수 실패 항목만 추려 클로드 코드(Claude Code)·커서(Cursor)에 바로 붙여넣을 수 있는
 * 구조화된 AI 수정 지시서를 생성합니다. (허용오차 안의 차이는 제외)
 */

import { SEVERITIES } from './plain.mjs';

function reviewLines(undetermined) {
  if (undetermined.length === 0) return [];
  return [
    '',
    '## 사람이 확인할 항목 (수정하지 말 것)',
    ...undetermined.map((u) => `- ${u.label} · ${u.propertyLabel}: ${u.reason}`)
  ];
}

function promptWithoutIssues({ meta, summary, undetermined }) {
  if (summary.verdict === 'pass') {
    return `# 픽셀게이트 검수 통과 (${meta.specName})\n비교한 시안·반응형·동작 항목이 모두 기준을 통과했습니다. 추가 수정이 필요하지 않습니다.`;
  }
  return [
    `# 픽셀게이트 판정 보류 (${meta.specName})`,
    undetermined.length > 0
      ? `수정할 결함은 찾지 못했지만 자동으로 판정하지 못한 항목이 ${undetermined.length}건 있습니다. 통과로 처리하지 마세요.`
      : '시안이나 요구사항과 비교한 항목이 없습니다. 통과로 처리하지 말고 시안 프레임과 요구사항을 확인하세요.',
    ...reviewLines(undetermined)
  ].join('\n');
}

export function generateAiFixPrompt(audit) {
  const { meta, summary, issues, undetermined } = audit;
  if (issues.length === 0) return promptWithoutIssues(audit);

  const lines = [
    `# 픽셀게이트 AI 수정 지시서`,
    `- 대상 화면: ${meta.targetUrl}`,
    `- 기준 시안: ${meta.specName} (${meta.figmaUrl})`,
    `- 허용오차 기준: ${meta.toleranceLabel} (허용오차 안의 차이 ${summary.filteredNoiseCount}건은 제외됨)`,
    `- 수정 대상: 총 ${summary.totalIssues}건 (치명 ${summary.criticalCount} · 주요 ${summary.majorCount} · 참고 ${summary.minorCount})`,
    ``,
    `## 작업 지침`,
    `1. 아래 목록의 실제 불일치 항목만 수정하고, 정상 통과한 스타일·구조는 건드리지 마세요.`,
    `2. 스타일 수정 시 하드코딩 대신 기존 디자인 토큰/CSS 변수를 우선 사용하세요.`,
    `3. 수정 완료 후 ${meta.viewports.join('·')}px 해상도와 실패했던 동작 시나리오를 다시 확인하세요.`,
    ``,
    `## 수정 체크리스트`
  ];

  for (const item of issues) {
    const sev = SEVERITIES[item.severity].label;
    // 실측값을 잰 너비와 단어가 끊긴 너비가 다르면 둘 다 적습니다.
    const broken = item.brokenAt ? `, ${item.brokenAt}에서 "${item.brokenWord}"로 끊김` : '';
    lines.push(
      `${item.index}. [${sev} / ${item.category}] ${item.label}`,
      `   - 문제: ${item.plain.text}`,
      `   - 대상 선택자: \`${item.selector}\` (해상도: ${item.viewports.join(', ')})`,
      `   - 기준값(${item.token}): ${item.expected} → 현재 실측값: ${item.actual} (${item.deltaText}${broken})`,
      `   - 수정 방법: ${item.fixHint}`
    );
  }

  lines.push(
    ...reviewLines(undetermined),
    ``,
    `## 완료 검증 명령 (선택)`,
    `수정 후 픽셀게이트 MCP(\`run_qa_audit\`) 또는 CLI로 재검수해 치명·주요 0건을 확인해 주세요.`
  );

  return lines.join('\n');
}
