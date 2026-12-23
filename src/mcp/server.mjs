#!/usr/bin/env node
/**
 * 픽셀게이트 경량 로컬 MCP 서버 (stdio JSON-RPC 2.0).
 * 툴 정의 토큰 오버헤드를 최소화하기 위해 핵심 툴 1종(run_qa_audit)만 제공합니다.
 * Content-Length 헤더 프레이밍과 NDJSON 줄 단위 프레이밍을 모두 지원합니다.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runTripleAudit } from '../core/auditor.mjs';
import { createReportStore } from '../reportStore.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const store = createReportStore(path.resolve(__dirname, '../../reports'));

const TOOL_DEF = {
  name: 'run_qa_audit',
  description: '피그마 시안(또는 데모 시안)·요구사항·실제 구현 URL을 로컬에서 3중 검수하고 1px 오탐을 제외한 한글 HTML 리포트와 AI 수정 지시서를 반환합니다. 같은 화면을 다시 검수하면 comparison에 해결·잔여·신규 결함이 담깁니다. summary.verdict가 pass일 때만 통과입니다.',
  inputSchema: {
    type: 'object',
    properties: {
      figma_url: {
        type: 'string',
        description: '피그마 프레임 URL(https://www.figma.com/design/...) 또는 데모 시안(demo://commerce-detail, demo://admin-dashboard)'
      },
      target_url: {
        type: 'string',
        description: '검수할 구현 화면 URL (예: http://127.0.0.1:4173/demo/commerce)'
      },
      requirements_text: {
        type: 'string',
        description: '선택: 줄 단위 한국어 요구사항/동작 체크리스트 ([요소], [클릭], [입력] 형식 지원)'
      },
      tolerance_preset: {
        type: 'string',
        enum: ['strict', 'standard', 'relaxed'],
        description: '1px 오탐 필터 허용오차 프리셋 (기본 standard ±2px)'
      },
      viewports: {
        type: 'array',
        items: { type: 'integer' },
        description: '검수 해상도 배열 (지원: 375, 768, 1280, 1440)'
      }
    },
    required: ['figma_url', 'target_url']
  }
};

let framingMode = 'ndjson';

function sendMessage(obj) {
  const json = JSON.stringify(obj);
  if (framingMode === 'content-length') {
    const bytes = Buffer.byteLength(json, 'utf8');
    process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

async function handleRequest(msg) {
  const { id, method, params } = msg;
  if (!method) return;

  try {
    if (method === 'initialize') {
      sendMessage({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion || '2025-03-26',
          capabilities: { tools: {} },
          serverInfo: { name: 'pixelgate-mcp', version: '0.1.0' }
        }
      });
      return;
    }

    if (method === 'notifications/initialized') {
      return;
    }

    if (method === 'ping') {
      sendMessage({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      sendMessage({
        jsonrpc: '2.0',
        id,
        result: { tools: [TOOL_DEF] }
      });
      return;
    }

    if (method === 'tools/call') {
      const name = params?.name;
      const args = params?.arguments || {};
      if (name !== 'run_qa_audit') {
        sendMessage({
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Unknown tool: ${name}` }
        });
        return;
      }

      const audit = await runTripleAudit({
        figmaUrl: args.figma_url,
        figmaToken: process.env.FIGMA_TOKEN || '',
        targetUrl: args.target_url,
        requirementsText: args.requirements_text || '',
        tolerancePreset: args.tolerance_preset || 'standard',
        viewports: args.viewports || [375, 768, 1280, 1440]
      });

      const { record, reportPath } = await store.save(audit, { prefix: 'mcp-audit' });
      const { meta, summary, comparison, filteredNoise, undetermined, issues, aiFixPrompt } = record;
      const payload = {
        reportPath,
        summary,
        notices: meta.notices,
        comparison,
        filteredNoise,
        undetermined,
        issues: issues.map(({ pin, shot, ...rest }) => rest),
        aiFixPrompt
      };

      sendMessage({
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            { type: 'text', text: JSON.stringify(payload, null, 2) }
          ]
        }
      });
      return;
    }

    if (id !== undefined) {
      sendMessage({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` }
      });
    }
  } catch (err) {
    if (id !== undefined) {
      sendMessage({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: `검수 실패: ${err.message}` }]
        }
      });
    }
  }
}

let buffer = Buffer.alloc(0);

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  drainBuffer();
});

function drainBuffer() {
  while (buffer.length > 0) {
    const str = buffer.toString('utf8');
    if (str.startsWith('Content-Length:')) {
      framingMode = 'content-length';
      const sep = buffer.indexOf('\r\n\r\n');
      if (sep === -1) return;
      const header = buffer.slice(0, sep).toString('utf8');
      const match = header.match(/Content-Length:\s*(\d+)/i);
      if (!match) return;
      const len = Number(match[1]);
      const bodyStart = sep + 4;
      if (buffer.length < bodyStart + len) return;
      const body = buffer.slice(bodyStart, bodyStart + len).toString('utf8');
      buffer = buffer.slice(bodyStart + len);
      try {
        handleRequest(JSON.parse(body));
      } catch {
        // ignore malformed
      }
    } else {
      const nl = buffer.indexOf('\n');
      if (nl === -1) return;
      const line = buffer.slice(0, nl).toString('utf8').trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      framingMode = 'ndjson';
      try {
        handleRequest(JSON.parse(line));
      } catch {
        // ignore malformed
      }
    }
  }
}
