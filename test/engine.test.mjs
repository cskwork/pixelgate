/** 정답 화면 모음으로 엔진 전체(시안 변환 → 실측 → 판정)를 검증합니다. Figma API만 가짜로 바꿉니다. */
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { runTripleAudit } from '../src/core/auditor.mjs';
import { CASES } from './fixtures/cases.mjs';

const realFetch = globalThis.fetch;
let server;
let origin;
let current;

const figmaReply = (url) => {
  if (url.includes('/nodes?')) return { name: '정답 시안', nodes: { '1:1': { document: current.design } } };
  if (url.endsWith('/comments')) return { comments: (current.comments || []).map((message) => ({ message })) };
  return { images: {} };
};

before(async () => {
  globalThis.fetch = async (url, options) => (String(url).startsWith('https://api.figma.com/')
    ? Response.json(figmaReply(String(url)))
    : realFetch(url, options));
  server = http.createServer((req, res) => {
    if (req.url === '/broken') {
      res.writeHead(500);
      return res.end('error');
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    // 엄격한 CSP를 쓰는 화면에서도 실측 코드가 돌아야 합니다.
    if (req.url === '/csp') res.setHeader('Content-Security-Policy', "script-src 'none'");
    return res.end(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><link rel="icon" href="data:,"></head><body>${current.pages?.[req.url] || current.html}</body></html>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  globalThis.fetch = realFetch;
  server.close();
});

const audit = (testCase, path = '/', extra = {}) => {
  current = testCase;
  return runTripleAudit({
    figmaUrl: 'https://www.figma.com/design/abc/x?node-id=1-1',
    figmaToken: 'test',
    targetUrl: origin + path,
    requirementsText: testCase.requirements,
    viewports: testCase.viewports || [1280],
    ...extra
  });
};

const DESCRIBE = { clean: '정상 화면에서 오탐을 내지 않는다', defect: '결함만 정확히 찾는다', hold: '근거가 부족하면 보류한다' };
for (const [kind, title] of Object.entries(DESCRIBE)) {
  describe(title, () => {
    for (const testCase of CASES.filter((c) => c.kind === kind)) {
      it(testCase.name, async () => {
        const result = await audit(testCase);
        const found = result.issues.map((i) => i.property).sort();
        assert.deepEqual(found, (testCase.expect || []).slice().sort(), JSON.stringify(result.issues, null, 1));
        const verdict = { clean: 'pass', defect: 'fail', hold: 'review' }[kind];
        assert.equal(result.summary.verdict, verdict, JSON.stringify(result.undetermined));
      });
    }
  });
}

describe('화면을 열 수 없을 때', () => {
  const page = CASES[0];
  it('오류 화면을 검수하지 않는다', () => assert.rejects(audit(page, '/broken'), /HTTP 500/));
  it('서버가 꺼져 있으면 할 일을 알려 준다', async () => {
    const closed = http.createServer();
    await new Promise((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const { port } = closed.address();
    await new Promise((resolve) => closed.close(resolve));
    await assert.rejects(audit(page, '/', { targetUrl: `http://127.0.0.1:${port}/` }), /개발 서버가 실행 중인지/);
  });
  it('브라우저가 막는 포트는 영어 오류 대신 이유를 알려 준다', () => assert.rejects(
    audit(page, '/', { targetUrl: 'http://127.0.0.1:1/' }),
    /접속을 막는 포트입니다/
  ));
  it('취소하면 멈춘다', () => assert.rejects(audit(page, '/', { signal: AbortSignal.timeout(300) }), /취소/));
  it('CSP가 엄격한 화면도 잰다', async () => {
    assert.equal((await audit(page, '/csp')).summary.verdict, 'pass');
  });
});

it('열리자마자 스크립트로 이동하는 화면은 도착한 곳에서 잰다', async () => {
  const testCase = CASES[0];
  const moving = `${testCase.html}<script>if(!location.hash)setTimeout(()=>{location.href='/?moved#ok'},300)</script>`;
  const result = await audit({ ...testCase, html: moving });
  assert.equal(result.summary.verdict, 'pass');
});

it('요소가 수천 개인 화면도 실측이 느려지지 않는다', async () => {
  const testCase = CASES[0];
  const filler = '<div><section><p><span>목록</span> 항목</p></section></div>'.repeat(2000);
  const design = { ...testCase.design, children: Array.from({ length: 120 }, (_, i) => ({ ...testCase.design.children[0], id: `t${i}` })) };
  const result = await audit({ ...testCase, design, html: testCase.html + filler });
  assert.equal(result.summary.verdict, 'pass');
  assert.ok(result.summary.durationMs < 20000, `${result.summary.durationMs}ms`);
});

it('넘침의 원인 요소를 개발자가 찾을 수 있는 선택자로 알려 준다', async () => {
  const result = await audit(CASES.find((c) => c.expect?.includes('overflow-x')));
  assert.equal(result.issues[0].selector, '#wide');
  assert.equal(result.issues[0].shot, 'vp375');
});
