/**
 * 검수 실패 항목만 추려 클로드 코드(Claude Code)·커서(Cursor)에 바로 붙여넣을 수 있는
 * 구조화된 AI 수정 지시서를 생성합니다. (1px 오탐 항목은 제외)
 */

const SEV_KO = {
  critical: '치명',
  major: '주요',
  minor: '참고'
};

export function generateAiFixPrompt(audit) {
  const { meta, summary, issues } = audit;
  if (!issues || issues.length === 0) {
    return `# 픽셀게이트 검수 통과 (${meta.specName})\n모든 시안·반응형·동작 기준을 통과했습니다. 추가 수정이 필요하지 않습니다.`;
  }

  const lines = [
    `# 픽셀게이트 AI 수정 지시서`,
    `- 대상 화면: ${meta.targetUrl}`,
    `- 기준 시안: ${meta.specName} (${meta.figmaUrl})`,
    `- 허용오차 기준: ${meta.toleranceLabel} (1px 미세 오탐 ${summary.filteredNoiseCount}건은 자동 제외됨)`,
    `- 수정 대상: 총 ${summary.totalIssues}건 (치명 ${summary.criticalCount} · 주요 ${summary.majorCount} · 참고 ${summary.minorCount})`,
    ``,
    `## 작업 지침`,
    `1. 아래 목록의 실제 불일치 항목만 수정하고, 정상 통과한 스타일·구조는 건드리지 마세요.`,
    `2. 스타일 수정 시 하드코딩 대신 기존 디자인 토큰/CSS 변수를 우선 사용하세요.`,
    `3. 수정 완료 후 375·768·1280·1440px 해상도와 실패했던 동작 시나리오를 다시 확인하세요.`,
    ``,
    `## 수정 체크리스트`
  ];

  for (const item of issues) {
    const sev = SEV_KO[item.severity] || item.severity;
    lines.push(
      `${item.index}. [${sev} / ${item.category}] ${item.label}`,
      `   - 대상 선택자: \`${item.selector}\` (해상도: ${item.viewport})`,
      `   - 기준값(${item.token}): ${item.expected} → 현재 실측값: ${item.actual} (${item.deltaText})`,
      `   - 수정 방법: ${item.fixHint}`
    );
  }

  lines.push(
    ``,
    `## 완료 검증 명령 (선택)`,
    `수정 후 픽셀게이트 MCP(\`run_qa_audit\`) 또는 CLI로 재검수해 치명·주요 0건을 확인해 주세요.`
  );

  return lines.join('\n');
}
