#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_SPECS } from './core/demoSpecs.mjs';
import { runTripleAudit, TOLERANCE_PRESETS } from './core/auditor.mjs';
import { createReportStore } from './reportStore.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DEMO_DIR = path.join(ROOT, 'demo');
const REPORTS_DIR = path.join(ROOT, 'reports');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 1024 * 1024) throw new Error('요청 크기가 1MB를 초과했습니다.');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error('요청 내용이 올바른 JSON이 아닙니다.');
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

async function serveFile(res, filePath) {
  try {
    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  }
}

/**
 * 이 서버는 사용자의 PC에서 임의 주소를 열 수 있습니다. 다른 웹사이트가 브라우저를 통해 검수를 실행하거나
 * 결과를 읽지 못하도록(CSRF, DNS 리바인딩) 이 PC의 주소로 온 같은 출처 요청만 받습니다.
 */
function isLocalRequest(req) {
  const hostname = (req.headers.host || '').replace(/:\d+$/, '');
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(hostname)) return false;
  const { origin } = req.headers;
  return !origin || origin === `http://${req.headers.host}`;
}

function auditResponse({ record, reportPath }) {
  return {
    ok: true,
    reportId: `${record.id}.html`,
    reportUrl: `/reports/${record.id}.html`,
    reportPath,
    ...record
  };
}

/** 브라우저가 연결을 끊으면 검수도 멈춥니다. */
async function handleAudit(req, res, store) {
  const body = await readJsonBody(req);
  const cancel = new AbortController();
  res.on('close', () => cancel.abort());
  const audit = await runTripleAudit({
    figmaUrl: body.figmaUrl,
    figmaToken: body.figmaToken || '',
    targetUrl: body.targetUrl,
    requirementsText: body.requirementsText || '',
    tolerancePreset: body.tolerancePreset || 'standard',
    viewports: body.viewports,
    signal: cancel.signal
  });
  if (cancel.signal.aborted) return;
  sendJson(res, 200, auditResponse(await store.save(audit)));
}

async function handleBetaSignup(req, res, reportsDir) {
  const body = await readJsonBody(req);
  const email = String(body.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) {
    return sendJson(res, 400, { ok: false, error: '올바른 이메일 주소를 입력해 주세요.' });
  }
  const record = {
    createdAt: new Date().toISOString(),
    email,
    teamType: String(body.teamType || '').trim(),
    note: String(body.note || '').trim()
  };
  await fs.mkdir(reportsDir, { recursive: true });
  await fs.appendFile(path.join(reportsDir, 'beta-leads.jsonl'), `${JSON.stringify(record)}\n`, 'utf8');
  return sendJson(res, 200, {
    ok: true,
    message: '신청 내용이 이 PC에 저장되었습니다. 아직 접수되지 않았으니 GitHub 신청 페이지에서 접수를 마쳐 주세요.'
  });
}

export function createAppServer({
  host = '127.0.0.1',
  port = Number(process.env.PORT || 4173),
  reportsDir = REPORTS_DIR
} = {}) {
  const store = createReportStore(reportsDir);

  const server = http.createServer(async (req, res) => {
    try {
      if (!isLocalRequest(req)) {
        return sendJson(res, 403, { ok: false, error: '이 PC에서 연 픽셀게이트 화면의 요청만 받습니다.' });
      }
      const pathname = decodeURIComponent(new URL(req.url || '/', `http://${host}:${port}`).pathname);
      const auditId = pathname.match(/^\/api\/audits\/([\w-]+)$/)?.[1];
      const isGet = req.method === 'GET';
      const isPost = req.method === 'POST';

      if (isGet && pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, service: 'pixelgate', version: '0.1.0' });
      }
      if (isGet && pathname === '/api/demos') {
        const origin = `http://${host}:${server.address().port}`;
        return sendJson(res, 200, {
          demos: Object.values(DEMO_SPECS).map((d) => ({
            id: d.id,
            name: d.name,
            figmaUrl: d.sourceUrl,
            targetUrl: `${origin}${d.defaultTargetPath}`,
            requirementsText: d.figmaComments.join('\n')
          })),
          tolerances: TOLERANCE_PRESETS,
          mcpServerPath: path.join(ROOT, 'src', 'mcp', 'server.mjs')
        });
      }
      if (isPost && pathname === '/api/audit') return await handleAudit(req, res, store);
      if (isPost && pathname === '/api/beta-signup') return await handleBetaSignup(req, res, reportsDir);

      if (isGet && pathname === '/api/audits') return sendJson(res, 200, { audits: await store.list() });
      if (isGet && auditId) {
        const record = await store.get(auditId);
        if (!record) return sendJson(res, 404, { ok: false, error: '검수 기록을 찾을 수 없습니다. 삭제했거나 파일이 손상된 기록입니다.' });
        return sendJson(res, 200, auditResponse({ record, reportPath: path.join(reportsDir, `${auditId}.html`) }));
      }
      if (req.method === 'DELETE' && auditId) {
        const removed = await store.remove(auditId);
        return sendJson(res, removed ? 200 : 404, removed ? { ok: true } : { ok: false, error: '이미 삭제된 기록입니다.' });
      }

      if (isGet && ['/demo/commerce', '/demo/admin'].includes(pathname)) {
        return await serveFile(res, path.join(DEMO_DIR, `${path.basename(pathname)}.html`));
      }
      if (isGet && pathname.startsWith('/reports/')) {
        const name = path.basename(pathname);
        if (!name.endsWith('.html')) return sendJson(res, 400, { error: 'Invalid report' });
        return await serveFile(res, path.join(reportsDir, name));
      }
      if (isGet) {
        const resolved = path.resolve(PUBLIC_DIR, `.${pathname === '/' ? '/index.html' : pathname}`);
        if (!resolved.startsWith(PUBLIC_DIR + path.sep)) {
          res.writeHead(403);
          return res.end('Forbidden');
        }
        return await serveFile(res, resolved);
      }
      res.writeHead(404);
      res.end('Not Found');
    } catch (err) {
      if (res.destroyed || res.headersSent) return;
      sendJson(res, 400, { ok: false, error: err.message || '검수 중 오류가 발생했습니다.' });
    }
  });

  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const host = '127.0.0.1';
  const port = Number(process.env.PORT || 4173);
  const server = createAppServer({ host, port });
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE'
      ? `${port} 포트를 다른 프로그램이 쓰고 있습니다. PORT=4174 npm start 처럼 다른 포트로 실행해 주세요.`
      : `서버를 시작하지 못했습니다. ${err.message}`);
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log(`픽셀게이트 로컬 서버 실행 중: http://${host}:${port}`);
  });
}
