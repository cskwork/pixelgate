/**
 * 배포되는 사이트의 생성물을 저장소의 실제 엔진으로 다시 만듭니다.
 *   site/engine/            체험판이 쓰는 엔진 사본
 *   site/samples/           데모 화면과 실제로 실행한 검수 리포트
 *   site/index.html         sample-prompt 표시 사이의 수정 지시서와 report-count의 결함 수
 * 엔진이나 데모를 고쳤다면 npm run build:site 로 갱신하세요. verify:site가 사본이 최신인지 확인합니다.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...parts) => path.join(ROOT, ...parts);

const ENGINE_FILES = ['color', 'plain', 'rules', 'probe', 'demoSpecs'];
const DEFAULT_PORT = 4173;
const REPORT_COUNT = /(<span id="report-count">)\d*(<\/span>)/;
const PROMPT = /(<!-- sample-prompt:start -->)[\s\S]*?(<!-- sample-prompt:end -->)/;

/** 엔진 실행 없이 원본에서 바로 만들 수 있는 사본들입니다. */
export async function siteCopies() {
  const engine = await Promise.all(ENGINE_FILES.map(async (name) => ({
    file: at('site', 'engine', `${name}.js`),
    content: `// src/core/${name}.mjs 사본입니다. 직접 고치지 말고 npm run build:site 를 실행하세요.\n${
      (await fs.readFile(at('src', 'core', `${name}.mjs`), 'utf8')).replace(/(from '\.\/\w+)\.mjs'/g, "$1.js'")
    }`
  })));
  const demo = { file: at('site', 'samples', 'commerce-demo.html'), content: await fs.readFile(at('demo', 'commerce.html'), 'utf8') };
  return [...engine, demo];
}

export const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function build() {
  const { runTripleAudit } = await import('../src/core/auditor.mjs');
  const { renderHtmlReport } = await import('../src/core/report.mjs');
  const { createAppServer } = await import('../src/server.mjs');

  await fs.mkdir(at('site', 'engine'), { recursive: true });
  for (const { file, content } of await siteCopies()) await fs.writeFile(file, content, 'utf8');

  const port = Number(process.env.PORT || DEFAULT_PORT);
  const server = createAppServer({ port });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
  try {
    const origin = `http://127.0.0.1:${port}`;
    const result = await runTripleAudit({ figmaUrl: 'demo://commerce-detail', targetUrl: `${origin}/demo/commerce` });
    // 다른 포트에서 만들어도 독자가 따라 할 수 있도록 설치 안내와 같은 기본 주소로 적습니다.
    const audit = JSON.parse(JSON.stringify(result).replaceAll(origin, `http://127.0.0.1:${DEFAULT_PORT}`));
    await fs.writeFile(at('site', 'samples', 'commerce-report.html'), renderHtmlReport(audit), 'utf8');
    const index = at('site', 'index.html');
    const html = await fs.readFile(index, 'utf8');
    if (!PROMPT.test(html) || !REPORT_COUNT.test(html)) throw new Error('site/index.html에서 sample-prompt 또는 report-count 표시를 찾지 못했습니다.');
    await fs.writeFile(index, html
      .replace(PROMPT, (_, start, end) => start + escapeHtml(audit.aiFixPrompt) + end)
      .replace(REPORT_COUNT, (_, start, end) => start + audit.summary.totalIssues + end), 'utf8');
    console.log(JSON.stringify(audit.summary));
  } finally {
    server.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build();
