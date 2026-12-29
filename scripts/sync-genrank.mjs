#!/usr/bin/env node
/**
 * GenRank.com 주간 순위 동기화 스크립트 (API 키가 발급되면 시드 대신 이걸로 교체)
 *
 *   GENRANK_API_KEY=... node scripts/sync-genrank.mjs
 *   GENRANK_API_KEY=... GENRANK_API_BASE=https://... node scripts/sync-genrank.mjs --dry-run
 *
 * 규칙
 *  - API 키는 오직 환경 변수 GENRANK_API_KEY 에서만 읽는다. 저장소·프런트·산출물에 절대 쓰지 않는다.
 *  - 키가 없으면 아무 일도 하지 않고 안내만 출력한다(0으로 종료하지 않음).
 *  - 결과는 data/genrank-live.json 에 "시드와 같은 스키마"로 저장한다.
 *    (bands / categories / brands[{rank,name,score,slug,url}] / week / edition / methodology / source:"genrank-api-live")
 *  - build.mjs 는 data/genrank-live.json 이 있으면 시드보다 먼저 읽는다.
 *
 * 주의: 공모전 페이지에서 API "경로" 자체는 아직 공개되지 않아 기본 경로를
 *      GENRANK_API_BASE 로 바꿀 수 있게 두었다. 키를 받으면 운영진 안내의 경로로 맞춘다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const KEY = process.env.GENRANK_API_KEY || '';
const API_BASE = (process.env.GENRANK_API_BASE || 'https://api.genrank.com/v1').replace(/\/$/, '');
const DRY = process.argv.includes('--dry-run');

if (!KEY) {
  console.error('[sync-genrank] GENRANK_API_KEY 환경 변수가 없습니다. 금고에서 꺼내 환경 변수로만 넘겨 주세요.');
  process.exit(2);
}

const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/genrank-seed.json'), 'utf8'));

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function getJson(url) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${KEY}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} — ${url}`);
  return res.json();
}

/**
 * 응답에서 상위 N개 브랜드를 뽑아 우리 스키마로 정규화한다.
 * GenRank 응답 필드 이름이 바뀌어도(예: brand/name, rank/position, score/points) 버티도록 별칭을 둔다.
 */
function normalizeBrands(json, categoryUrl) {
  const rows = Array.isArray(json) ? json
    : (json.brands || json.ranking || json.items || json.data || json.results || []);
  return rows.slice(0, 6).map((row, i) => {
    const name = row.name || row.brand || row.brand_name || row.label || String(row);
    const score = Number(row.score ?? row.points ?? row.index ?? row.value ?? 0);
    const rank = Number(row.rank ?? row.position ?? row.rank_position ?? i + 1);
    const url = row.url || row.page_url || row.detail_url ||
      `https://www.genrank.com/ko-kr/e/${encodeURIComponent(String(name).replace(/ /g, '-').toLowerCase())}`;
    return { rank, name: String(name), score: Math.round(score * 10) / 10, slug: slug(row.slug || row.id || name) || `brand-${rank}`, url };
  }).sort((a, b) => a.rank - b.rank);
}

async function main() {
  const out = {
    source: 'genrank-api-live',
    sourceNote: `scripts/sync-genrank.mjs 가 ${new Date().toISOString()} 에 GenRank API(${API_BASE})로 받아 만든 라이브 데이터입니다.`,
    week: seed.week, edition: seed.edition, methodology: seed.methodology,
    panel: seed.panel, site: seed.site,
    bands: seed.bands, comfort: seed.comfort,
    categories: JSON.parse(JSON.stringify(seed.categories)),
    warnings: [],
  };

  for (const cat of out.categories) {
    const url = `${API_BASE}/categories/${encodeURIComponent(cat.id)}/ranking?week=latest&limit=6`;
    try {
      if (DRY) { console.log(`[dry-run] GET ${url}`); continue; }
      const json = await getJson(url);
      const brands = normalizeBrands(json, cat.genrankUrl);
      if (!brands.length) throw new Error('empty brands');
      cat.brands = brands;
      if (json.week) out.week = json.week;
      if (json.edition) out.edition = json.edition;
      console.log(`[ok] ${cat.id} — ${brands.length} brands`);
    } catch (err) {
      out.warnings.push(`${cat.id}: ${err.message} — 시드 값 유지`);
      console.warn(`[warn] ${cat.id}: ${err.message} (시드 유지)`);
    }
  }

  if (DRY) { console.log('[dry-run] 요청만 계산했습니다. 파일은 쓰지 않았습니다.'); return; }
  const target = path.join(ROOT, 'data/genrank-live.json');
  fs.writeFileSync(target, JSON.stringify(out, null, 2) + '\n');
  console.log(`[done] ${path.relative(ROOT, target)} — 경고 ${out.warnings.length}건`);
}

main().catch((err) => { console.error('[sync-genrank] 실패:', err.message); process.exit(1); });
