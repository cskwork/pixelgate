#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { runTripleAudit } from './core/auditor.mjs';
import { renderHtmlReport } from './core/report.mjs';

function parseArgs(argv) {
  const out = {
    spec: 'demo://commerce-detail',
    url: '',
    token: process.env.FIGMA_TOKEN || '',
    req: '',
    tolerance: 'standard',
    viewports: [375, 768, 1280, 1440],
    outPath: ''
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--spec' && next) { out.spec = next; i += 1; }
    else if (arg === '--url' && next) { out.url = next; i += 1; }
    else if (arg === '--token' && next) { out.token = next; i += 1; }
    else if (arg === '--req' && next) { out.req = next; i += 1; }
    else if (arg === '--tolerance' && next) { out.tolerance = next; i += 1; }
    else if (arg === '--viewports' && next) {
      out.viewports = next.split(',').map((v) => Number(v.trim())).filter(Boolean);
      i += 1;
    }
    else if (arg === '--out' && next) { out.outPath = next; i += 1; }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (!args.url) {
  console.error('사용법: node src/cli.mjs --spec demo://commerce-detail --url http://127.0.0.1:4173/demo/commerce [--tolerance standard] [--viewports 375,768,1280,1440] [--out reports/out.html]');
  process.exit(1);
}

const audit = await runTripleAudit({
  figmaUrl: args.spec,
  figmaToken: args.token,
  targetUrl: args.url,
  requirementsText: args.req,
  tolerancePreset: args.tolerance,
  viewports: args.viewports
});

const html = renderHtmlReport(audit);
const targetOut = args.outPath
  ? path.resolve(args.outPath)
  : path.resolve(process.cwd(), 'reports', `cli-audit-${Date.now()}.html`);
await fs.mkdir(path.dirname(targetOut), { recursive: true });
await fs.writeFile(targetOut, html, 'utf8');

console.log(JSON.stringify({
  reportPath: targetOut,
  summary: audit.summary,
  filteredNoiseCount: audit.filteredNoise.length,
  issueCount: audit.issues.length
}, null, 2));
