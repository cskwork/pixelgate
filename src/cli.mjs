#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { runTripleAudit } from './core/auditor.mjs';
import { compareAudits, isComparable } from './core/compare.mjs';
import { renderHtmlReport } from './core/report.mjs';
import { renderTextSummary } from './core/textSummary.mjs';
import { toRecord } from './reportStore.mjs';

const USAGE = `사용법: pixelgate --url <구현 화면 주소> [옵션]

  --spec <주소>        피그마 프레임 URL 또는 데모 시안 (기본 demo://commerce-detail)
  --url <주소>         검수할 구현 화면 (필수)
  --token <토큰>       Figma 토큰. 셸 기록에 남지 않도록 FIGMA_TOKEN 환경 변수를 권장합니다.
  --req <문장>         요구사항. 여러 건은 줄바꿈으로 나눕니다.
  --req-file <파일>    요구사항을 텍스트 파일에서 읽습니다.
  --tolerance <값>     strict | standard | relaxed (기본 standard)
  --viewports <목록>   375,768,1280,1440 가운데 선택
  --out <파일>         HTML 리포트 경로 (기본 reports/cli-audit-<시각>.html)
  --json <파일>        다음 검수와 비교할 수 있는 결과 기록 저장
  --baseline <파일>    이전 --json 기록과 비교
  --fail-on <값>       critical | major | minor | review | none (기본 none)
                       이 심각도 이상의 결함이 있으면 종료 코드 2로 끝납니다.
                       review는 판정 보류가 있을 때도 실패로 처리합니다.
  --help               이 도움말

터미널에서는 결함을 한 건씩 문장으로 보여 줍니다. 출력을 파이프나 파일로 넘기면
표준 출력에 JSON 요약이 나오고, 문장은 표준 오류로 나옵니다.

종료 코드: 0 정상, 1 실행 오류, 2 --fail-on 기준 미달
예) pixelgate --spec demo://commerce-detail --url http://127.0.0.1:4173/demo/commerce --fail-on major`;

const FAIL_LEVELS = {
  none: () => false,
  critical: (s) => s.criticalCount > 0,
  major: (s) => s.criticalCount + s.majorCount > 0,
  minor: (s) => s.totalIssues > 0,
  review: (s) => s.verdict !== 'pass'
};
const TOLERANCES = ['strict', 'standard', 'relaxed'];

function parseArgs(argv) {
  const out = {
    spec: 'demo://commerce-detail', url: '', token: '', req: '', 'req-file': '', tolerance: 'standard',
    viewports: '375,768,1280,1440', out: '', json: '', baseline: '', 'fail-on': 'none', help: false
  };
  for (let i = 0; i < argv.length; i += 1) {
    const name = argv[i].replace(/^--/, '');
    if (!argv[i].startsWith('--') || !Object.hasOwn(out, name)) throw new Error(`알 수 없는 옵션입니다: ${argv[i]}`);
    if (name === 'help') {
      out.help = true;
      continue;
    }
    i += 1;
    if (argv[i] === undefined) throw new Error(`--${name} 뒤에 값이 필요합니다.`);
    out[name] = argv[i];
  }
  if (!Object.hasOwn(FAIL_LEVELS, out['fail-on'])) throw new Error(`--fail-on 값은 ${Object.keys(FAIL_LEVELS).join(', ')} 중 하나여야 합니다.`);
  if (!TOLERANCES.includes(out.tolerance)) throw new Error(`--tolerance 값은 ${TOLERANCES.join(', ')} 중 하나여야 합니다.`);
  return out;
}

async function readBaseline(file) {
  let record;
  try {
    record = JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (cause) {
    throw new Error(`비교할 기록을 읽지 못했습니다: ${file}`, { cause });
  }
  if (!record.meta || !Array.isArray(record.issues)) throw new Error(`픽셀게이트 --json 기록이 아닙니다: ${file}`);
  return record;
}

async function writeFile(file, content) {
  const target = path.resolve(file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content, 'utf8');
  return target;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(USAGE);
    return;
  }
  if (!args.url) throw new Error(`--url 이 필요합니다.\n\n${USAGE}`);

  const baseline = args.baseline ? await readBaseline(args.baseline) : null;
  const fileRequirements = args['req-file'] ? await fs.readFile(args['req-file'], 'utf8') : '';
  const audit = await runTripleAudit({
    figmaUrl: args.spec,
    figmaToken: args.token,
    targetUrl: args.url,
    requirementsText: [args.req, fileRequirements].filter(Boolean).join('\n'),
    tolerancePreset: args.tolerance,
    viewports: args.viewports.split(',').map((v) => v.trim()).filter(Boolean),
    onProgress: ({ message }) => process.stderr.isTTY && console.error(message)
  });
  if (baseline && !isComparable(baseline, audit)) {
    throw new Error('--baseline 기록의 시안, 화면 주소 또는 허용오차가 이번 검수와 달라 비교할 수 없습니다.');
  }
  audit.comparison = baseline ? compareAudits(baseline, audit) : null;

  const reportPath = await writeFile(args.out || path.join('reports', `cli-audit-${Date.now()}.html`), renderHtmlReport(audit));
  const jsonPath = args.json ? await writeFile(args.json, JSON.stringify(toRecord(audit), null, 2)) : undefined;

  // 터미널에서는 읽을 문장만 보여 줍니다. 파이프나 CI에서는 표준 출력의 JSON을 그대로 지키고 문장은 표준 오류로 보냅니다.
  const text = renderTextSummary(audit, reportPath);
  if (process.stdout.isTTY) console.log(text);
  else {
    console.error(text);
    console.log(JSON.stringify({
      reportPath,
      jsonPath,
      summary: audit.summary,
      notices: audit.meta.notices,
      undetermined: audit.undetermined,
      filteredNoiseCount: audit.filteredNoise.length,
      issueCount: audit.issues.length,
      comparison: audit.comparison || undefined
    }, null, 2));
  }
  if (FAIL_LEVELS[args['fail-on']](audit.summary)) process.exitCode = 2;
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
