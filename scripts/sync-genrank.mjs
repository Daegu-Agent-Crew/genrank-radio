#!/usr/bin/env node
/**
 * GenRank.com 주간 순위 동기화 스크립트 (API 키가 발급되면 시드 대신 이걸로 교체)
 *
 *   GENRANK_API_KEY=... node scripts/sync-genrank.mjs
 *   GENRANK_API_KEY=... GENRANK_API_BASE=https://... node scripts/sync-genrank.mjs --dry-run
 *
 * 규칙
 *  - API 키는 오직 환경 변수 GENRANK_API_KEY 에서만 읽는다. 저장소·프런트·산출물에 절대 쓰지 않는다.
 *  - 키가 없으면 아무 일도 하지 않고 안내만 출력한다(종료 코드 2).
 *  - 결과는 data/genrank-live.json 에 "시드와 같은 스키마"로 저장한다.
 *    (bands / categories / brands[{rank,name,score,slug,url,prevRank,wiki}] / week / edition / methodology / source)
 *  - build.mjs 는 data/genrank-live.json 이 있으면 시드보다 먼저 읽는다.
 *  - 카테고리가 하나도 받아지지 않으면 파일을 쓰지 않는다(시드가 라이브로 둔갑하지 않게).
 *
 * 정규화 (normalizeBrands)
 *  - 응답 필드 이름이 달라도 버티도록 name/brand, rank/position, score/points 별칭을 둔다.
 *  - 순위는 받은 순위·점수로 정렬한 뒤 1..6 으로 다시 매긴다(동순위·빈 순위가 와도 주파수가 겹치지 않게).
 *  - slug·위키 제목·링크는 같은 이름의 기존 브랜드에서 이어받는다(한글 이름이 brand-1 로 바뀌어 og 이미지가 끊기지 않게).
 *  - 지난주 순위는 API가 주면 그 값을, 아니면 같은 주의 기존 값을 쓰고, 모르면 null(“미확인”)로 둔다.
 *
 * 주의: 공모전 페이지에서 API "경로" 자체는 아직 공개되지 않아 기본 경로를
 *      GENRANK_API_BASE 로 바꿀 수 있게 두었다. 키를 받으면 운영진 안내의 경로로 맞춘다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MAX_BRANDS = 6;

export const asciiSlug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const normName = (s) => String(s).replace(/\s+/g, '').toLowerCase();
const isHttps = (u) => typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(u);
const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

export function genrankEntityUrl(name) {
  return `https://www.genrank.com/ko-kr/e/${encodeURIComponent(String(name).trim().replace(/\s+/g, '-'))}`;
}

/**
 * 응답에서 상위 6개 브랜드를 뽑아 우리 스키마로 정규화한다.
 * @param json      API 응답 (배열 또는 {brands|ranking|items|data|results:[]})
 * @param baseCat   같은 카테고리의 기존 데이터(시드 또는 지난 live). slug·wiki·url·prevRank 를 이어받는 데 쓴다.
 * @param opts      { sameWeek, baseIsLastWeek } 기존 데이터가 같은 주면 prevRank 를 그대로, 바로 지난주면 그 주 순위를 prevRank 로 쓴다.
 */
export function normalizeBrands(json, baseCat, opts = {}) {
  const rows = Array.isArray(json) ? json
    : (json && (json.brands || json.ranking || json.items || json.data || json.results)) || [];
  const base = new Map(((baseCat && baseCat.brands) || []).map((b) => [normName(b.name), b]));

  const parsed = rows.map((row, i) => {
    const r = typeof row === 'string' ? { name: row } : (row || {});
    const name = String(r.name ?? r.brand ?? r.brand_name ?? r.label ?? '').trim();
    return {
      name,
      apiRank: num(r.rank ?? r.position ?? r.rank_position),
      score: num(r.score ?? r.points ?? r.index ?? r.value) ?? 0,
      apiPrev: num(r.prevRank ?? r.prev_rank ?? r.previous_rank ?? r.last_week_rank),
      apiSlug: r.slug ?? r.id ?? null,
      apiUrl: r.url ?? r.page_url ?? r.detail_url ?? null,
      apiWiki: r.wiki ?? r.wikipedia ?? null,
      order: i,
    };
  }).filter((r) => r.name);

  parsed.sort((a, b) => {
    if (a.apiRank != null && b.apiRank != null && a.apiRank !== b.apiRank) return a.apiRank - b.apiRank;
    if (a.score !== b.score) return b.score - a.score;
    return a.order - b.order;
  });

  const usedSlugs = new Set();
  return parsed.slice(0, MAX_BRANDS).map((r, i) => {
    const rank = i + 1;
    const prev = base.get(normName(r.name));
    let slug = prev && prev.slug ? prev.slug : asciiSlug(r.apiSlug || '') || asciiSlug(r.name);
    if (!slug || usedSlugs.has(slug)) slug = `${(baseCat && baseCat.id) || 'brand'}-${rank}`;
    usedSlugs.add(slug);
    const url = isHttps(r.apiUrl) ? r.apiUrl : (prev && isHttps(prev.url) ? prev.url : genrankEntityUrl(r.name));
    let prevRank = r.apiPrev;
    if (prevRank == null && prev && opts.sameWeek) prevRank = prev.prevRank ?? null;
    else if (prevRank == null && prev && opts.baseIsLastWeek) prevRank = prev.rank;
    const out = { rank, name: r.name, score: Math.round(r.score * 10) / 10, slug, url, prevRank: prevRank ?? null };
    const wiki = r.apiWiki || (prev && prev.wiki);
    if (wiki) out.wiki = String(wiki);
    return out;
  });
}

// "2026-53" → 바로 앞 주 "2026-52" (ISO 주차: 1주 앞은 전년도 마지막 주 52 또는 53)
export function previousWeek(week) {
  const m = /^(\d{4})-(\d{1,2})$/.exec(String(week || ''));
  if (!m) return null;
  const y = Number(m[1]), w = Number(m[2]);
  if (w > 1) return `${y}-${String(w - 1).padStart(2, '0')}`;
  // 전년도 12월 28일은 항상 그 해의 마지막 ISO 주에 속한다
  const d = new Date(Date.UTC(y - 1, 11, 28));
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThu = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const last = 1 + Math.round(((d - firstThu) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
  return `${y - 1}-${String(last).padStart(2, '0')}`;
}

async function main() {
  const KEY = process.env.GENRANK_API_KEY || '';
  const API_BASE = (process.env.GENRANK_API_BASE || 'https://api.genrank.com/v1').replace(/\/$/, '');
  const DRY = process.argv.includes('--dry-run');
  if (!KEY) {
    console.error('[sync-genrank] GENRANK_API_KEY 환경 변수가 없습니다. 금고에서 꺼내 환경 변수로만 넘겨 주세요.');
    process.exit(2);
  }
  const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/genrank-seed.json'), 'utf8'));
  const target = path.join(ROOT, 'data/genrank-live.json');
  // 이어받을 기준: 지난 live 가 있으면 그것, 없으면 시드
  const base = fs.existsSync(target) ? JSON.parse(fs.readFileSync(target, 'utf8')) : seed;
  const baseCat = Object.fromEntries(base.categories.map((c) => [c.id, c]));

  async function getJson(url) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${KEY}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} — ${url}`);
    return res.json();
  }

  const out = {
    source: 'genrank-api-live',
    sourceNote: `scripts/sync-genrank.mjs 가 ${new Date().toISOString()} 에 GenRank API(${API_BASE})로 받아 만든 라이브 데이터입니다.`,
    week: seed.week, edition: seed.edition, methodology: seed.methodology,
    panel: seed.panel, site: seed.site,
    bands: seed.bands, comfort: seed.comfort,
    categories: JSON.parse(JSON.stringify(seed.categories)),
    updatedAt: new Date().toISOString().slice(0, 10),
    warnings: [],
  };

  let ok = 0;
  for (const cat of out.categories) {
    const url = `${API_BASE}/categories/${encodeURIComponent(cat.id)}/ranking?week=latest&limit=${MAX_BRANDS}`;
    try {
      if (DRY) { console.log(`[dry-run] GET ${url}`); continue; }
      const json = await getJson(url);
      const week = json && json.week ? String(json.week) : out.week;
      const brands = normalizeBrands(json, baseCat[cat.id] || cat, {
        sameWeek: week === base.week,
        baseIsLastWeek: previousWeek(week) === base.week,
      });
      if (!brands.length) throw new Error('empty brands');
      cat.brands = brands;
      if (json.week) out.week = String(json.week);
      if (json.edition) out.edition = String(json.edition);
      ok += 1;
      console.log(`[ok] ${cat.id} — ${brands.length} brands`);
    } catch (err) {
      out.warnings.push(`${cat.id}: ${err.message} — 시드 값 유지`);
      console.warn(`[warn] ${cat.id}: ${err.message} (시드 유지)`);
    }
  }

  if (DRY) { console.log('[dry-run] 요청만 계산했습니다. 파일은 쓰지 않았습니다.'); return; }
  if (ok === 0) {
    console.error('[sync-genrank] 받아진 카테고리가 없어 genrank-live.json 을 쓰지 않았습니다. 빌드는 시드로 계속됩니다.');
    process.exit(1);
  }
  if (ok < out.categories.length) out.source = 'genrank-api-live-partial';
  fs.writeFileSync(target, JSON.stringify(out, null, 2) + '\n');
  console.log(`[done] ${path.relative(ROOT, target)} — ${ok}/${out.categories.length} 카테고리, 경고 ${out.warnings.length}건`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => { console.error('[sync-genrank] 실패:', err.message); process.exit(1); });
}
