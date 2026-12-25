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

describe('쉬운 설명', () => {
  const plainOf = (expected, actual) => mergeIssues(judgeNodes(measured(expected, actual), standard).issues)[0].plain;
  it('무엇이 얼마나 다른지 코드 없이 말한다', () => {
    assert.equal(plainOf({ gap: 12 }, { gap: 4 }).text, '제목의 요소 사이 간격이 시안보다 8px 좁습니다.');
    assert.equal(plainOf({ height: 44 }, { height: 34 }).text, '제목의 높이가 시안보다 10px 낮습니다.');
    assert.equal(plainOf({ backgroundColor: '#0066CC' }, { backgroundColor: '#6D28D9' }).text, '제목의 배경색이 시안과 다릅니다.');
    assert.equal(plainOf({ fontWeight: 700 }, { fontWeight: 400 }).text, '제목의 글자가 시안보다 가늡니다.');
  });
  it('글자 크기에는 다른 허용오차를 썼다고 밝힌다', () => {
    assert.equal(plainOf({ fontSize: 24 }, { fontSize: 26 }).limit, '글자 크기 허용오차 ±1px');
    assert.equal(plainOf({ height: 48 }, { height: 45 }).limit, '허용오차 ±2px');
    assert.match(judgeNodes(measured({ fontSize: 24 }, { fontSize: 25 }), standard).filteredNoise[0].reason, /글자 크기 허용오차 ±1px/);
    for (const { label, px, fontPx } of Object.values(TOLERANCE_PRESETS)) assert.ok(label.includes(`(±${px}px, 글자 크기 ±${fontPx}px)`), label);
  });
  it('줄바꿈과 터치 크기를 CSS 값이나 선택자 없이 설명한다', () => {
    const metrics = {
      overflowPx: 69,
      clipped: [],
      smallTargets: [{ selector: '#qty', text: '수량', height: 40, rect: {} }],
      badHangulWrap: [{ selector: 'p', text: '무료배송 구매 쿠폰', brokenWord: '구 / 매', wordBreak: 'normal', rect: {} }]
    };
    const plains = mergeIssues(judgeViewport(375, metrics)).map((i) => i.plain);
    assert.deepEqual(plains.map((p) => p.text), [
      '375px 너비에서 화면이 옆으로 69px 넘칩니다.',
      '"수량"의 누르는 영역이 권장 높이보다 4px 낮습니다.',
      '"무료배송 구매 쿠폰"의 단어 "구매"가 두 줄로 나뉩니다.'
    ]);
    assert.doesNotMatch(JSON.stringify(plains), /keep-all|normal|#qty/);
  });
  it('다른 너비에서 실제로 끊긴 단어를 근거로 보여 준다', () => {
    const [atDesign] = judgeNodes(measured({ wordBreak: 'keep-all' }, { wordBreak: 'break-all' }), standard).issues;
    const metrics = { overflowPx: 0, clipped: [], smallTargets: [], badHangulWrap: [{ selector: '#title', text: '주전자 세트', brokenWord: '세 / 트', wordBreak: 'break-all', rect: { x: 24, y: 570, width: 300, height: 72 } }] };
    const [merged] = mergeIssues([atDesign, ...judgeViewport(375, metrics)]);
    assert.equal(merged.plain.text, '제목의 단어 "세트"가 375px 너비에서 두 줄로 나뉩니다.');
    // 그림의 번호도 끊기지 않은 시안 너비가 아니라 끊긴 너비로 가야 한다
    assert.deepEqual([merged.shot, merged.pin.y], ['vp375', 570]);
    assert.equal(merged.plain.widths, '375px에서 끊김, 1280px에는 자르는 설정만 있음');
    const prompt = generateAiFixPrompt({ meta: { viewports: [1280, 375] }, summary: {}, issues: [merged], undetermined: [] });
    assert.match(prompt, /실측값: break-all \(.+, 375px에서 "세 \/ 트"로 끊김\)/);
    // 재검수 비교가 쓰는 값은 그대로다
    assert.deepEqual([merged.nodeId, merged.viewport, merged.viewports], ['n1', '1280px', ['1280px', '375px']]);
  });
  it('시안 너비에서도 끊겼거나 어디서도 끊기지 않았으면 시안 너비의 그림을 쓴다', () => {
    const at = (brokenWord) => judgeNodes(measured({ wordBreak: 'keep-all' }, { wordBreak: 'break-all', brokenWord }), standard).issues;
    const narrow = judgeViewport(375, { overflowPx: 0, clipped: [], smallTargets: [], badHangulWrap: [{ selector: '#title', text: '주전자 세트', brokenWord: '세 / 트', wordBreak: 'break-all', rect: { x: 24, y: 570, width: 300, height: 72 } }] });
    const [both] = mergeIssues([...at('주 / 전자'), ...narrow]);
    assert.deepEqual([both.shot, both.pin.y, both.plain.widths], [undefined, 0, '375px, 1280px']);
    const [none] = mergeIssues(at(null));
    assert.deepEqual([none.shot, none.pin.y, none.plain.widths], [undefined, 0, '1280px']);
    assert.match(none.plain.text, /잘릴 수 있습니다/);
  });
  it('통과율이 몇 개 중 몇 개인지 함께 준다', () => {
    const summary = summarize({ issues: [{ severity: 'minor' }], filteredNoise: [{}], passedSpecs: [{}, {}], undetermined: [], behaviorResults: [], viewportCount: 1 });
    assert.deepEqual([summary.passedCount, summary.checkedCount, summary.passRate], [4, 5, 80]);
  });
});
