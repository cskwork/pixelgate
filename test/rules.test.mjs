import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { colorDistance, toHex } from '../src/core/color.mjs';
import { compareAudits, isComparable } from '../src/core/compare.mjs';
import { flattenFigmaFrame, parseFigmaUrl } from '../src/core/figmaSpec.mjs';
import { generateAiFixPrompt } from '../src/core/promptGen.mjs';
import { parseRequirements } from '../src/core/requirements.mjs';
import { judgeNodes, judgeViewport, mergeIssues, summarize, TOLERANCE_PRESETS } from '../src/core/rules.mjs';

const { standard, strict } = TOLERANCE_PRESETS;
const measured = (expected, actual, extra = {}) => [{
  node: { id: 'n1', label: '제목', token: 'typo/title', expected },
  state: 'found',
  selector: '#title',
  interactive: false,
  rect: { x: 0, y: 0, width: 100, height: 20 },
  actual: { halfShortSide: 24, ...actual },
  ...extra
}];

describe('판정 규칙', () => {
  it('허용오차의 경계값은 오탐으로 제외하고, 넘으면 결함으로 올린다', () => {
    const at = (height) => judgeNodes(measured({ height: 48 }, { height }), standard);
    assert.equal(at(48).passedSpecs.length, 1);
    assert.equal(at(46).filteredNoise.length, 1);
    assert.equal(at(45.9).issues.length, 1);
    assert.equal(judgeNodes(measured({ height: 48 }, { height: 46 }), strict).issues.length, 1);
  });
  it('높이 44px 미만은 누를 수 있는 요소일 때만 치명으로 본다', () => {
    const run = (interactive) => judgeNodes(measured({ height: 24 }, { height: 20 }, { interactive }), standard).issues[0].severity;
    assert.equal(run(true), 'critical');
    assert.equal(run(false), 'major');
  });
  it('색을 읽지 못하면 결함이 아니라 보류로 남긴다', () => {
    const result = judgeNodes(measured({ color: '#000000' }, { color: null }), standard);
    assert.equal(result.issues.length, 0);
    assert.equal(result.undetermined.length, 1);
  });
  it('데스크톱 너비에서는 터치 크기를 묻지 않는다', () => {
    const metrics = { overflowPx: 0, clipped: [], badHangulWrap: [], smallTargets: [{ selector: 'a', text: '홈', height: 20, rect: {} }] };
    assert.equal(judgeViewport(1280, metrics).length, 0);
    assert.equal(judgeViewport(375, metrics)[0].severity, 'major');
  });
  it('같은 요소의 터치 크기 결함은 해상도마다 반복하지 않는다', () => {
    const issue = (viewport) => ({ property: 'minHeight', selector: '#a', severity: 'minor', viewport });
    const merged = mergeIssues([issue('375px'), issue('768px'), { property: 'color', selector: '#b', severity: 'critical' }]);
    assert.deepEqual(merged.map((i) => [i.index, i.property]), [[1, 'color'], [2, 'minHeight']]);
  });
  it('해상도마다 정도가 다르면 가장 심한 실측값을 남긴다', () => {
    const issue = (viewport, severity) => ({ property: 'minHeight', selector: '#a', severity, viewport });
    const [merged] = mergeIssues([issue('375px', 'minor'), issue('768px', 'major')]);
    assert.deepEqual([merged.severity, merged.viewport, merged.viewports], ['major', '768px', ['375px', '768px']]);
  });
  it('높이 결함이 터치 크기 결함을 설명할 때만 하나로 줄인다', () => {
    const height = (actual) => ({ property: 'height', selector: '#a', severity: 'critical', actual, viewport: '1280px' });
    const touch = (actual, severity, viewport = '375px') => ({ property: 'minHeight', selector: '#a', severity, actual, viewport });
    const left = (...issues) => mergeIssues(issues).filter((i) => i.property === 'minHeight').map((i) => [i.actual, i.viewports]);
    assert.deepEqual(left(height('34px'), touch('34px', 'minor')), []);
    assert.deepEqual(left(height('60px'), touch('18px', 'major')), [['18px', ['375px']]]);
    assert.deepEqual(left(height('40px'), touch('18px', 'major'), touch('40px', 'minor', '768px')), [['18px', ['375px', '768px']]]);
  });
  it('결함이 하나라도 있으면 통과율이 100%로 반올림되지 않는다', () => {
    const passedSpecs = Array.from({ length: 999 }, () => ({}));
    const summary = summarize({ issues: [{ severity: 'minor' }], filteredNoise: [], passedSpecs, undetermined: [], behaviorResults: [], viewportCount: 1 });
    assert.equal(summary.passRate, 99);
    assert.equal(summary.verdict, 'fail');
  });
  it('색 표기를 정규화한다', () => {
    assert.equal(toHex('rgb(0, 102, 204)'), '#0066CC');
    assert.equal(toHex('#fff'), '#FFFFFF');
    assert.equal(colorDistance('#000000', 'transparent'), null);
  });
});

describe('요구사항 해석', () => {
  const one = (text) => parseRequirements(text)[0];
  it('값에 공백이 있거나 비어 있어도 읽는다', () => {
    const { fieldLabel, value, triggerText, expectText } = one('[입력] 이름=김 철수 후 저장 -> 저장했습니다');
    assert.deepEqual([fieldLabel, value, triggerText, expectText], ['이름', '김 철수', '저장', '저장했습니다']);
    assert.equal(one('[입력] 이름= 후 저장 -> 입력해 주세요').value, '');
    assert.equal(one('[입력] 수량=0 클릭 후 구매 → 안내').triggerText, '구매');
  });
  it('목록 기호만 지우고 문장 앞의 숫자는 지킨다', () => {
    assert.equal(one('1. 10% 할인 배너가 보여야 함').targetText, '10% 할인 배너');
    assert.equal(one('- [클릭] 담기 => 완료').type, 'click_expect');
  });
  it('형식이 어긋난 줄은 실행하지 않고 사람에게 넘긴다', () => {
    assert.equal(one('[클릭] 담기').type, 'manual');
  });
  it('피그마 댓글은 검수 형식만, 중복 없이 읽는다', () => {
    const steps = parseRequirements('[요소] 구매 버튼', ['이 색 괜찮나요?', '[요소] 구매 버튼']);
    assert.equal(steps.length, 1);
  });
});

describe('피그마 변환', () => {
  it('피그마 주소만 받는다', () => {
    assert.equal(parseFigmaUrl('https://www.figma.com/design/abc/x?node-id=1-2').nodeId, '1:2');
    assert.equal(parseFigmaUrl('https://evilfigma.com/design/abc'), null);
  });
  it('숨긴 레이어와 반투명 칠은 기준으로 삼지 않는다', () => {
    const text = (extra) => ({ id: 't', type: 'TEXT', name: 'T', characters: 'Title', style: { fontSize: 20 }, fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }], ...extra });
    const nodes = (extra) => flattenFigmaFrame({ type: 'FRAME', children: [text(extra)] }).nodes;
    assert.equal(nodes({})[0].expected.color, '#000000');
    assert.equal(nodes({ visible: false }).length, 0);
    assert.equal(nodes({ opacity: 0.5 })[0].expected.color, undefined);
    assert.equal(nodes({ fills: [{ type: 'SOLID', color: {} }, { type: 'GRADIENT_LINEAR' }] })[0].expected.color, undefined);
  });
  it('항목이 많으면 잘랐다고 알린다', () => {
    const children = Array.from({ length: 200 }, (_, i) => ({ id: `${i}`, type: 'TEXT', characters: `T${i}`, style: { fontSize: 14 } }));
    const { nodes, skippedCount } = flattenFigmaFrame({ type: 'FRAME', children });
    assert.equal(nodes.length, 120);
    assert.equal(skippedCount, 80);
  });
});

describe('재검수 비교', () => {
  const issue = (nodeId, property, index) => ({ nodeId, property, index, label: nodeId, severity: 'major' });
  const audit = (over = {}) => ({
    meta: { figmaUrl: 'f', targetUrl: 't', tolerancePreset: 'standard', viewports: [375], auditedAt: '2026-12-01T00:00:00.000Z' },
    issues: [], passedSpecs: [], filteredNoise: [], undetermined: [], behaviorResults: [], ...over
  });
  const overflow = { property: 'overflow-x', selector: '#wide', viewport: '375px', category: '반응형 레이아웃 깨짐', index: 1 };

  it('해결, 남음, 신규를 가린다', () => {
    const result = compareAudits(
      audit({ issues: [issue('a', 'color', 1), issue('b', 'height', 2)] }),
      audit({ issues: [issue('b', 'height', 1), issue('c', 'gap', 2)], passedSpecs: [{ nodeId: 'a', property: 'color' }] })
    );
    assert.deepEqual([result.resolved.length, result.remainingCount, result.newIndexes], [1, 1, [2]]);
  });
  it('이번에 재지 않은 결함을 해결로 세지 않는다', () => {
    const before = audit({ issues: [issue('a', 'color', 1), overflow, { requirement: 'R', property: 'click_expect', index: 3 }] });
    const now = audit({ undetermined: [{ nodeId: 'a', property: 'color' }], behaviorResults: [{ raw: 'R', status: 'inconclusive' }] });
    now.meta = { ...now.meta, viewports: [1280] };
    const result = compareAudits(before, now);
    assert.equal(result.resolved.length, 0);
    assert.equal(result.notChecked.length, 3);
  });
  it('결함이 있던 너비를 모두 다시 재야 해결로 센다', () => {
    const broken = (viewport) => ({ property: 'wordBreak', selector: '#x', category: '한글 타이포그래피', severity: 'minor', viewport });
    const before = audit({ issues: mergeIssues([broken('375px'), broken('1280px')]) });
    const again = (viewports) => {
      const now = audit();
      now.meta = { ...now.meta, viewports };
      return compareAudits(before, now);
    };
    assert.deepEqual(before.issues.map((i) => i.viewports), [['375px', '1280px']]);
    assert.deepEqual([again([375]).resolved.length, again([375]).notChecked.length], [0, 1]);
    assert.deepEqual([again([375, 1280]).resolved.length, again([375, 1280]).notChecked.length], [1, 0]);
  });
  it('시안 항목과 해상도 검사에서 함께 나온 줄바꿈 결함을 하나로 본다', () => {
    const page = (viewport) => ({ property: 'wordBreak', selector: '#a', category: '한글 타이포그래피', severity: 'major', viewport });
    const node = { ...issue('a', 'wordBreak', 1), selector: '#a', viewport: '1280px' };
    const before = audit({ issues: mergeIssues([node, page('375px')]) });
    assert.deepEqual(before.issues.map((i) => [i.nodeId, i.viewports]), [['a', ['1280px', '375px']]]);
    const now = (issues, viewports) => {
      const next = audit({ issues: mergeIssues(issues), passedSpecs: [{ nodeId: 'a', property: 'wordBreak' }] });
      next.meta = { ...next.meta, viewports };
      return compareAudits(before, next);
    };
    assert.equal(now([], [1280]).notChecked.length, 1);
    assert.equal(now([page('375px')], [375, 1280]).remainingCount, 1);
    assert.equal(now([], [375, 1280]).resolved.length, 1);
  });
  it('높이 결함에 가려진 터치 크기 결함을 해결로 세지 않는다', () => {
    const touch = { property: 'minHeight', selector: '#buy', category: '접근성·터치 타깃', severity: 'minor', actual: '36px', viewport: '375px' };
    const resolvedWith = (actual) => {
      const height = { ...issue('buy', 'height', 1), selector: '#buy', actual };
      const found = actual === '36px' ? [height, touch] : [height];
      return compareAudits(audit({ issues: mergeIssues([touch]) }), audit({ issues: mergeIssues(found) })).resolved.length;
    };
    assert.equal(resolvedWith('36px'), 0);
    assert.equal(resolvedWith('60px'), 1);
  });
  it('허용오차가 다르면 비교하지 않는다', () => {
    const relaxed = audit();
    relaxed.meta = { ...relaxed.meta, tolerancePreset: 'relaxed' };
    assert.equal(isComparable(audit(), relaxed), false);
  });
});

it('판정을 보류한 검수를 통과로 안내하지 않는다', () => {
  const base = { meta: { specName: '시안' }, issues: [], undetermined: [] };
  assert.match(generateAiFixPrompt({ ...base, summary: { verdict: 'pass' } }), /검수 통과/);
  const held = generateAiFixPrompt({ ...base, summary: { verdict: 'review' } });
  assert.match(held, /통과로 처리하지 말고/);
  assert.doesNotMatch(held, /검수 통과/);
});
