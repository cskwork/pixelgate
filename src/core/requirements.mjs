/**
 * 한국어 요구사항/피그마 주석 텍스트를 실행 가능한 Playwright 동작 검수 스텝으로 파싱합니다.
 *
 * 지원 형식:
 * - [요소] 바로 구매하기 버튼이 화면에 표시되어야 함
 * - [클릭] 장바구니 담기 -> 장바구니에 상품이 담겼습니다
 * - [입력] 수량=0 후 바로 구매하기 -> 수량은 1개 이상 입력해 주세요
 * - 일반 문장도 키워드 규칙으로 자동 해석
 */

export function parseRequirements(rawText = '', extraLines = []) {
  const lines = [
    ...(Array.isArray(extraLines) ? extraLines : []),
    ...String(rawText || '').split(/\r?\n/)
  ]
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter(Boolean);

  const seen = new Set();
  const steps = [];

  for (const line of lines) {
    if (seen.has(line)) continue;
    seen.add(line);

    // 1. [입력] 라벨=값 후 버튼 -> 기대 텍스트
    const inputMatch = line.match(/^\[입력\]\s*([^=]+?)\s*=\s*(\S+)\s*(?:후|클릭\s*후)?\s*(.+?)\s*->\s*(.+)$/);
    if (inputMatch) {
      steps.push({
        id: `req-${steps.length + 1}`,
        raw: line,
        type: 'input_submit',
        fieldLabel: inputMatch[1].trim(),
        value: inputMatch[2].trim(),
        triggerText: inputMatch[3].trim(),
        expectText: inputMatch[4].trim()
      });
      continue;
    }

    // 2. [클릭] 대상 -> 기대 텍스트
    const clickMatch = line.match(/^\[클릭\]\s*(.+?)\s*->\s*(.+)$/);
    if (clickMatch) {
      steps.push({
        id: `req-${steps.length + 1}`,
        raw: line,
        type: 'click_expect',
        triggerText: clickMatch[1].trim(),
        expectText: clickMatch[2].trim()
      });
      continue;
    }

    // 3. [요소] 대상 텍스트
    const visibleMatch = line.match(/^\[요소\]\s*(.+)$/);
    if (visibleMatch) {
      const phrase = visibleMatch[1]
        .replace(/(?:버튼|요소|영역|메뉴)?(?:이|가)?\s*(?:화면에|정상)?\s*(?:표시|노출|보여)(?:되어야|돼야|해야)\s*함?\.?$/, '')
        .trim();
      steps.push({
        id: `req-${steps.length + 1}`,
        raw: line,
        type: 'visible',
        targetText: phrase || visibleMatch[1].trim()
      });
      continue;
    }

    // 4. 일반 한국어 문장 휴리스틱 ('A 클릭 시 B' 형태)
    const naturalClick = line.match(/['"]?([^'"]+?)(?:['"]?)\s*(?:버튼)?\s*(?:을|를)?\s*클릭\s*(?:시|하면)\s*['"]?([^'"]+?)['"]?(?:이|가)?\s*(?:열려야|표시|노출|반영|나와야)/);
    if (naturalClick) {
      steps.push({
        id: `req-${steps.length + 1}`,
        raw: line,
        type: 'click_expect',
        triggerText: naturalClick[1].trim(),
        expectText: naturalClick[2].trim()
      });
      continue;
    }

    // 5. 기본: 핵심 키워드 노출 확인
    const fallbackKeyword = line.replace(/(?:이|가|은|는)?\s*(?:보여야|표시되어야|있어야)\s*함?\.?$/, '').trim();
    if (fallbackKeyword.length >= 2) {
      steps.push({
        id: `req-${steps.length + 1}`,
        raw: line,
        type: 'visible',
        targetText: fallbackKeyword
      });
    }
  }

  return steps;
}
