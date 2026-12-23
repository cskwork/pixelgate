/**
 * 한국어 요구사항과 피그마 댓글을 실행 가능한 동작 검수 단계로 바꿉니다.
 *
 * - [요소] 바로 구매하기 버튼이 화면에 표시되어야 함
 * - [클릭] 장바구니 담기 -> 장바구니에 상품이 담겼습니다
 * - [입력] 수량=0 후 바로 구매하기 -> 수량은 1개 이상 입력해 주세요
 * - 'A' 클릭 시 'B' 표시 / B가 보여야 함
 *
 * 규칙으로 해석할 수 없는 문장은 억지로 실행하지 않고 type: 'manual'(사람이 확인)로 돌려줍니다.
 */

const ARROW = '(?:->|→|=>)';
const INPUT = new RegExp(`^\\[입력\\]\\s*([^=]+?)\\s*=\\s*(.*?)\\s*(?:클릭\\s*)?후\\s+(.+?)\\s*${ARROW}\\s*(.+)$`);
const INPUT_WITHOUT_AFTER = new RegExp(`^\\[입력\\]\\s*([^=]+?)\\s*=\\s*(\\S+)\\s+(.+?)\\s*${ARROW}\\s*(.+)$`);
const CLICK = new RegExp(`^\\[클릭\\]\\s*(.+?)\\s*${ARROW}\\s*(.+)$`);
const VISIBLE = /^\[요소\]\s*(.+)$/;
const NATURAL_CLICK = /['"]?([^'"]+?)(?:['"]?)\s*(?:버튼)?\s*(?:을|를)?\s*클릭\s*(?:시|하면)\s*['"]?([^'"]+?)['"]?(?:이|가)?\s*(?:열려야|표시|노출|반영|나와야)/;
const VISIBLE_SUFFIX = /(?:\s*(?:버튼|요소|영역|메뉴))?(?:이|가)?\s*(?:화면에|정상)?\s*(?:표시|노출|보여)(?:되어야|돼야|해야)\s*(?:함|한다|합니다)?\.?$/;
const NATURAL_VISIBLE = /^['"]?(.+?)['"]?(?:이|가|은|는)?\s*(?:화면에\s*)?(?:보여야|표시되어야|표시돼야|노출되어야|있어야)\s*(?:함|한다|합니다)?\.?$/;

function parseLine(line) {
  const input = line.match(INPUT) || line.match(INPUT_WITHOUT_AFTER);
  if (input) {
    return { type: 'input_submit', fieldLabel: input[1], value: input[2], triggerText: input[3].trim(), expectText: input[4].trim() };
  }
  const click = line.match(CLICK);
  if (click) return { type: 'click_expect', triggerText: click[1].trim(), expectText: click[2].trim() };

  const visible = line.match(VISIBLE);
  if (visible) return { type: 'visible', targetText: visible[1].replace(VISIBLE_SUFFIX, '').trim() || visible[1].trim() };

  if (/^\[/.test(line)) return null;
  const naturalClick = line.match(NATURAL_CLICK);
  if (naturalClick) return { type: 'click_expect', triggerText: naturalClick[1].trim(), expectText: naturalClick[2].trim() };
  const naturalVisible = line.match(NATURAL_VISIBLE);
  if (naturalVisible) return { type: 'visible', targetText: naturalVisible[1].trim() };
  return null;
}

/**
 * 직접 입력한 줄은 모두 결과에 남깁니다. 피그마 댓글은 대부분 대화이므로 검수 형식으로 읽히는 것만 씁니다.
 */
export function parseRequirements(rawText = '', commentLines = []) {
  const typed = String(rawText || '').split(/\r?\n/).map((line) => ({ line, typed: true }));
  const comments = (Array.isArray(commentLines) ? commentLines : [])
    .flatMap((c) => String(c).split(/\r?\n/))
    .map((line) => ({ line, typed: false }));

  const steps = [];
  const seen = new Set();
  for (const entry of [...comments, ...typed]) {
    const raw = entry.line.replace(/^\s*(?:[-*•]\s*|\d+[.)]\s+)*/, '').trim();
    if (!raw || seen.has(raw)) continue;
    const parsed = parseLine(raw);
    if (!parsed && !entry.typed) continue;
    seen.add(raw);
    steps.push({ id: `req-${steps.length + 1}`, raw, ...(parsed || { type: 'manual' }) });
  }
  return steps;
}
