#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_SPECS } from './core/figma.mjs';
import { runTripleAudit, TOLERANCE_PRESETS } from './core/auditor.mjs';
import { renderHtmlReport } from './core/report.mjs';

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
  return raw ? JSON.parse(raw) : {};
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
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  }
}

export function createAppServer({ host = '127.0.0.1', port = Number(process.env.PORT || 4173) } = {}) {
  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', `http://${host}:${port}`);
    const pathname = urlObj.pathname;

    try {
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, service: 'pixelgate', version: '0.1.0' });
      }

      if (req.method === 'GET' && pathname === '/api/demos') {
        const origin = `http://${host}:${server.address().port}`;
        const demos = Object.values(DEMO_SPECS).map((d) => ({
          id: d.id,
          name: d.name,
          figmaUrl: d.sourceUrl,
          targetUrl: `${origin}${d.defaultTargetPath}`,
          requirementsText: d.figmaComments.join('\n')
        }));
        return sendJson(res, 200, {
          demos,
          tolerances: TOLERANCE_PRESETS,
          mcpServerPath: path.join(ROOT, 'src', 'mcp', 'server.mjs')
        });
      }

      if (req.method === 'POST' && pathname === '/api/audit') {
        const body = await readJsonBody(req);
        const audit = await runTripleAudit({
          figmaUrl: body.figmaUrl,
          figmaToken: body.figmaToken || '',
          targetUrl: body.targetUrl,
          requirementsText: body.requirementsText || '',
          tolerancePreset: body.tolerancePreset || 'standard',
          viewports: body.viewports || [375, 768, 1280, 1440]
        });

        await fs.mkdir(REPORTS_DIR, { recursive: true });
        const reportId = `audit-${Date.now()}.html`;
        const reportPath = path.join(REPORTS_DIR, reportId);
        const html = renderHtmlReport(audit);
        await fs.writeFile(reportPath, html, 'utf8');

        return sendJson(res, 200, {
          ok: true,
          reportId,
          reportUrl: `/reports/${reportId}`,
          reportPath,
          meta: audit.meta,
          summary: audit.summary,
          issues: audit.issues,
          filteredNoise: audit.filteredNoise,
          behaviorResults: audit.behaviorResults,
          aiFixPrompt: audit.aiFixPrompt
        });
      }

      if (req.method === 'POST' && pathname === '/api/beta-signup') {
        const body = await readJsonBody(req);
        const email = String(body.email || '').trim();
        const teamType = String(body.teamType || '').trim();
        const note = String(body.note || '').trim();
        if (!email || !email.includes('@')) {
          return sendJson(res, 400, { ok: false, error: '올바른 이메일 주소를 입력해 주세요.' });
        }
        await fs.mkdir(REPORTS_DIR, { recursive: true });
        const record = { createdAt: new Date().toISOString(), email, teamType, note };
        await fs.appendFile(path.join(REPORTS_DIR, 'beta-leads.jsonl'), JSON.stringify(record) + '\n', 'utf8');
        return sendJson(res, 200, { ok: true, message: '유료 베타 신청이 로컬에 저장되었습니다.' });
      }

      if (req.method === 'GET' && pathname === '/demo/commerce') {
        return await serveFile(res, path.join(DEMO_DIR, 'commerce.html'));
      }
      if (req.method === 'GET' && pathname === '/demo/admin') {
        return await serveFile(res, path.join(DEMO_DIR, 'admin.html'));
      }

      if (req.method === 'GET' && pathname.startsWith('/reports/')) {
        const safeName = path.basename(pathname);
        if (!safeName.endsWith('.html')) return sendJson(res, 400, { error: 'Invalid report' });
        return await serveFile(res, path.join(REPORTS_DIR, safeName));
      }

      if (req.method === 'GET') {
        const target = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        const resolved = path.resolve(PUBLIC_DIR, target);
        if (!resolved.startsWith(PUBLIC_DIR)) {
          res.writeHead(403); return res.end('Forbidden');
        }
        return await serveFile(res, resolved);
      }

      res.writeHead(404); res.end('Not Found');
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message || '검수 중 오류가 발생했습니다.' });
    }
  });

  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const host = '127.0.0.1';
  const port = Number(process.env.PORT || 4173);
  const server = createAppServer({ host, port });
  server.listen(port, host, () => {
    console.log(`픽셀게이트 로컬 서버 실행 중: http://${host}:${port}`);
  });
}
