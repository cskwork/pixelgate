/** 저장소, 로컬 서버, CLI가 같은 결과를 안전하게 주고받는지 확인합니다. */
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createReportStore } from '../src/reportStore.mjs';
import { createAppServer } from '../src/server.mjs';

const CLI = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
const MCP = fileURLToPath(new URL('../src/mcp/server.mjs', import.meta.url));
const SECRET = 'figd_secret-token';
let dir;
let server;
let origin;

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pixelgate-test-'));
  server = createAppServer({ reportsDir: dir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.closeAllConnections();
  server.close();
  await fs.rm(dir, { recursive: true });
});

const post = (body, headers = {}) => fetch(`${origin}/api/audit`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body)
});
const adminAudit = () => ({ figmaUrl: 'demo://admin-dashboard', figmaToken: SECRET, targetUrl: `${origin}/demo/admin`, viewports: [1280] });
const rawGet = (headers) => new Promise((resolve, reject) => {
  http.get(`${origin}/api/audits`, { headers }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
});

describe('검수 API와 기록', () => {
  it('검수하고, 기록을 다시 열고, 재검수를 비교하고, 지운다', async () => {
    const first = await (await post(adminAudit())).json();
    assert.equal(first.ok, true);
    assert.equal(first.summary.verdict, 'pass');
    assert.equal(first.comparison, null);
    assert.equal(first.reportUrl, `/reports/${first.reportId}`);

    const second = await (await post(adminAudit())).json();
    assert.equal(second.comparison.previousId, first.id);

    const reopened = await (await fetch(`${origin}/api/audits/${second.id}`)).json();
    assert.deepEqual(reopened.issues, second.issues);
    assert.match(await (await fetch(origin + second.reportUrl)).text(), /이전 검수와 비교/);

    assert.equal((await fetch(`${origin}/api/audits/${first.id}`, { method: 'DELETE' })).status, 200);
    assert.equal((await fetch(`${origin}/api/audits/${first.id}`)).status, 404);
    assert.equal((await (await fetch(`${origin}/api/audits`)).json()).audits.length, 1);
  });

  it('피그마 토큰을 어떤 파일에도 남기지 않는다', async () => {
    for (const name of await fs.readdir(dir)) {
      assert.equal((await fs.readFile(path.join(dir, name), 'utf8')).includes(SECRET), false, name);
    }
  });

  it('잘못된 입력은 이유와 함께 거절한다', async () => {
    assert.match((await (await post('{oops')).json()).error, /JSON/);
    assert.match((await (await post({ figmaUrl: 'demo://__proto__', targetUrl: origin })).json()).error, /알 수 없는 데모/);
    assert.match((await (await post({ figmaUrl: 'demo://admin-dashboard', targetUrl: 'http://' })).json()).error, /URL/);
  });

  it('다른 웹사이트의 요청은 받지 않는다', async () => {
    assert.equal((await post(adminAudit(), { Origin: 'https://evil.example' })).status, 403);
    assert.equal(await rawGet({ Host: 'evil.example' }), 403);
    assert.equal(await rawGet({ Host: `localhost:${server.address().port}` }), 200);
  });
});

it('리포트의 번호와 설명이 서로 이어지고, 쉬운 문장이 먼저 나온다', async () => {
  const audit = await (await post({ figmaUrl: 'demo://commerce-detail', targetUrl: `${origin}/demo/commerce`, viewports: [375] })).json();
  const html = await (await fetch(origin + audit.reportUrl)).text();
  for (const { index, pin, plain } of audit.issues) {
    assert.ok(html.includes(`id="issue-${index}"`), `${index}번 설명`);
    assert.equal(html.includes(`href="#pin-${index}"`), html.includes(`id="pin-${index}"`), `${index}번의 그림 링크`);
    if (pin) assert.ok(html.includes(`href="#issue-${index}"`), `${index}번 핀`);
    assert.doesNotMatch(plain.text, /data-qa-id|keep-all/);
  }
  assert.match(html, /먼저 고칠 것/);
});

describe('이전 버전의 저장 파일', () => {
  it('v0.1.0 HTML 리포트와 깨진 기록을 목록에서 구분한다', async () => {
    const old = await fs.mkdtemp(path.join(os.tmpdir(), 'pixelgate-old-'));
    await fs.writeFile(path.join(old, 'audit-1764400000000.html'), '<h1>v0.1.0</h1>');
    await fs.writeFile(path.join(old, 'audit-1764400000001.html'), '<h1>x</h1>');
    await fs.writeFile(path.join(old, 'audit-1764400000001.json'), '{"version":');
    await fs.writeFile(path.join(old, 'beta-leads.jsonl'), '{}');
    const store = createReportStore(old);
    assert.deepEqual((await store.list()).map((e) => e.detail), ['damaged', 'none']);
    assert.equal(await store.remove('beta-leads'), false);
    assert.equal(await store.get('../../package'), null);
    await fs.rm(old, { recursive: true });
  });
});

/** 자식 프로세스의 Figma 응답을 한도(120개)보다 항목이 많은 시안으로 바꿉니다. */
const FAKE_FIGMA = { ...process.env, FIGMA_TOKEN: 'test', NODE_OPTIONS: `--import=${new URL('./fixtures/fakeFigma.mjs', import.meta.url)}` };
const FIGMA_URL = 'https://www.figma.com/design/abc/x?node-id=1-1';
const PARTIAL = ['--spec', FIGMA_URL, '--viewports', '1280'];
function assertPartial({ summary, notices, undetermined }) {
  assert.equal(summary.verdict, 'review');
  assert.match(notices.join(), /앞의 120개만 비교/);
  assert.deepEqual(undetermined.map((u) => u.label), ['비교하지 않은 시안 항목 6개']);
}

it('MCP도 일부만 비교한 검수를 통과로 돌려주지 않는다', async () => {
  const child = spawn(process.execPath, [MCP], { env: FAKE_FIGMA, stdio: ['pipe', 'pipe', 'inherit'] });
  const args = { figma_url: FIGMA_URL, target_url: `${origin}/demo/commerce`, viewports: [1280] };
  child.stdin.end(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'run_qa_audit', arguments: args } })}\n`);
  let out = '';
  for await (const chunk of child.stdout) out += chunk;
  const payload = JSON.parse(JSON.parse(out).result.content[0].text);
  assertPartial(payload);
  for (const file of [payload.reportPath, payload.reportPath.replace(/html$/, 'json')]) await fs.rm(file);
});

describe('CLI', () => {
  const run = (...args) => new Promise((resolve) => {
    execFile(process.execPath, [CLI, ...args], { env: args.includes(FIGMA_URL) ? FAKE_FIGMA : process.env }, (err, stdout, stderr) => resolve({ code: err?.code || 0, stdout, stderr }));
  });
  it('기준에 못 미치면 종료 코드 2, 이전 기록과 비교', async () => {
    const json = path.join(dir, 'base.json');
    const args = ['--spec', 'demo://commerce-detail', '--url', `${origin}/demo/commerce`, '--viewports', '375', '--out', path.join(dir, 'cli.html')];
    const first = await run(...args, '--json', json, '--fail-on', 'critical');
    assert.equal(first.code, 2, first.stderr);
    assert.match(first.stderr, /1\. \[치명\] .+/);
    assert.match(first.stderr, /375px 너비에서 화면이 옆으로 69px 넘칩니다/);
    const second = await run(...args, '--baseline', json);
    assert.equal(second.code, 0, second.stderr);
    const { comparison, issueCount } = JSON.parse(second.stdout);
    assert.equal(comparison.remainingCount, issueCount);
  });
  it('지원하지 않는 해상도를 다른 값으로 바꾸지 않고 알려 준다', async () => {
    const { code, stderr } = await run('--url', origin, '--viewports', '375,999');
    assert.equal(code, 1);
    assert.match(stderr, /검사 해상도는 375, 768, 1280, 1440/);
  });
  it('시안 항목을 일부만 비교했으면 통과시키지 않고 이유를 출력한다', async () => {
    const { code, stdout, stderr } = await run(...PARTIAL, '--url', `${origin}/demo/commerce`, '--out', path.join(dir, 'partial.html'), '--fail-on', 'review');
    assert.equal(code, 2, stderr);
    assertPartial(JSON.parse(stdout));
  });
  it('잘못 쓴 옵션을 알려 준다', async () => {
    const { code, stderr } = await run('--fail-on', 'everything');
    assert.equal(code, 1);
    assert.match(stderr, /--fail-on 값은/);
  });
});
