/**
 * 검수 결과를 reports 폴더에 보관합니다. 검수 한 번이 같은 이름의 파일 두 개입니다.
 *   audit-<시각>.html           공유용 리포트 (v0.1.0부터 쓰던 형식)
 *   audit-<시각>.json           다시 열기와 재검수 비교에 쓰는 기록
 * Figma 토큰은 어떤 파일에도 저장하지 않습니다.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { compareAudits, isComparable } from './core/compare.mjs';
import { renderHtmlReport } from './core/report.mjs';

const RECORD_VERSION = 1;
const ID_PATTERN = /^(?:mcp-)?audit-(\d+)$/;

/** 이미지를 뺀 가벼운 기록. 화면 목록과 비교에는 이 정보만 있으면 됩니다. */
export function toRecord(audit, id = null) {
  const { primaryShotDataUrl, referenceImageDataUrl, viewportAudits, ...rest } = audit;
  return { version: RECORD_VERSION, id, ...rest };
}

export function createReportStore(dir) {
  const file = (name) => path.join(dir, name);

  async function reserveId(prefix) {
    await fs.mkdir(dir, { recursive: true });
    for (let stamp = Date.now(); ; stamp += 1) {
      const id = `${prefix}-${stamp}`;
      try {
        await fs.writeFile(file(`${id}.html`), '', { flag: 'wx' });
        return id;
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
      }
    }
  }

  async function readRecord(id) {
    const record = JSON.parse(await fs.readFile(file(`${id}.json`), 'utf8'));
    if (record.version !== RECORD_VERSION || !record.meta || !record.summary || !Array.isArray(record.issues)) {
      throw new Error('지원하지 않는 기록 형식입니다.');
    }
    return record;
  }

  async function filesByAudit() {
    const names = await fs.readdir(dir).catch((err) => {
      if (err.code === 'ENOENT') return [];
      throw err;
    });
    const groups = new Map();
    for (const name of names) {
      const id = name.split('.')[0];
      if (!ID_PATTERN.test(id)) continue;
      groups.set(id, [...(groups.get(id) || []), name]);
    }
    return groups;
  }

  const stampOf = (id) => Number(id.match(ID_PATTERN)[1]);

  /** 최신순 목록. JSON 기록이 없거나 깨진 리포트도 HTML은 열 수 있게 남겨 둡니다. */
  async function list() {
    const groups = await filesByAudit();
    const entries = await Promise.all([...groups].map(async ([id, names]) => {
      const base = { id, auditedAt: new Date(stampOf(id)).toISOString(), reportUrl: `/reports/${id}.html` };
      if (!names.includes(`${id}.html`)) return null;
      if (!names.includes(`${id}.json`)) {
        const { size } = await fs.stat(file(`${id}.html`));
        return size > 0 ? { ...base, detail: 'none' } : null;
      }
      try {
        const { meta, summary, comparison } = await readRecord(id);
        return {
          ...base,
          detail: 'full',
          meta,
          summary,
          resolvedCount: comparison ? comparison.resolved.length : null
        };
      } catch {
        return { ...base, detail: 'damaged' };
      }
    }));
    return entries.filter(Boolean).sort((a, b) => stampOf(b.id) - stampOf(a.id));
  }

  async function findPrevious(audit) {
    const match = (await list()).find((e) => e.detail === 'full' && isComparable(e, audit));
    return match ? readRecord(match.id) : null;
  }

  /** 이전 검수와 비교한 뒤 저장합니다. JSON을 마지막에 옮겨 쓰므로 목록에 반쯤 쓴 기록이 보이지 않습니다. */
  async function save(audit, { prefix = 'audit' } = {}) {
    const previous = await findPrevious(audit);
    const id = await reserveId(prefix);
    try {
      const compared = { ...audit, comparison: previous ? compareAudits(previous, audit) : null };
      const reportPath = file(`${id}.html`);
      await fs.writeFile(reportPath, renderHtmlReport(compared), 'utf8');
      const record = toRecord(compared, id);
      await fs.writeFile(file(`${id}.json.tmp`), JSON.stringify(record), 'utf8');
      await fs.rename(file(`${id}.json.tmp`), file(`${id}.json`));
      return { record, reportPath };
    } catch (err) {
      await remove(id).catch(() => {});
      throw err;
    }
  }

  async function remove(id) {
    const names = (await filesByAudit()).get(id);
    if (!names) return false;
    await Promise.all(names.map((name) => fs.rm(file(name), { force: true })));
    return true;
  }

  async function get(id) {
    if (!ID_PATTERN.test(id)) return null;
    return readRecord(id).catch(() => null);
  }

  return { save, list, get, remove };
}
