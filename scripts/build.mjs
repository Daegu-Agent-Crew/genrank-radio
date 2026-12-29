#!/usr/bin/env node
/**
 * 주파수 한 칸 옆 — 정적 사이트 빌더 (의존성 0, Node 18+)
 *
 *   node scripts/build.mjs
 *
 * data/genrank-seed.json → docs/ 아래 정적 HTML 75장 + assets/data.js + sitemap/robots
 *   docs/index.html                               메인 (첫 HTML에 본문 포함)
 *   docs/b/{band}/index.html                      밴드 4장
 *   docs/c/{category}/index.html                  카테고리 10장
 *   docs/s/{band}/{freq-slug}/index.html          주파수(브랜드) 60장
 *   docs/assets/{styles.css,app.js,data.js,favicon.svg}
 *   docs/robots.txt · docs/sitemap.xml · docs/404.html
 *
 * 모든 내부 링크는 상대 경로라서 루트(로컬)에서도 /genrank-radio/ 서브패스(GitHub Pages)에서도 그대로 열린다.
 * canonical · og:url · og:image · sitemap · robots의 Sitemap 줄만 SITE 상수를 쓴다.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
// 테스트용: GENRANK_DOCS_DIR 로 출력 폴더, GENRANK_DATA_FILE 로 데이터 파일을 바꿀 수 있다(기본은 docs/ 와 live→seed).
const DOCS = process.env.GENRANK_DOCS_DIR ? path.resolve(process.env.GENRANK_DOCS_DIR) : path.join(ROOT, 'docs');
const OG_DIR = path.join(ROOT, 'docs');
const SITE = 'https://daegu-agent-crew.github.io/genrank-radio/';

const LIVE = path.join(ROOT, 'data/genrank-live.json');
const SEED_PATH = process.env.GENRANK_DATA_FILE ? path.resolve(process.env.GENRANK_DATA_FILE)
  : fs.existsSync(LIVE) ? LIVE : path.join(ROOT, 'data/genrank-seed.json');
const seed = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
if (SEED_PATH === LIVE) console.log('using live data: data/genrank-live.json');

/* ── 브라우저와 같은 순수 함수(src/shared.js)를 그대로 불러 쓴다 ─────────── */
const sharedCtx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src/shared.js'), 'utf8'), sharedCtx, { filename: 'src/shared.js' });
const S = sharedCtx.window.GRShared;

/* ── 데이터 검증: 틀린 데이터로 조용히 잘못된 사이트를 만들지 않는다 ─────── */
const RANK_STEP_CHECK = 0.2;
const problems = [];
const catIds = new Set(seed.categories.map((c) => c.id));
for (const band of seed.bands) {
  for (const cid of band.categories) if (!catIds.has(cid)) problems.push(`밴드 ${band.id}: 없는 카테고리 ${cid}`);
}
for (const cat of seed.categories) {
  const ranks = cat.brands.map((b) => b.rank);
  const expected = cat.brands.map((_, i) => i + 1);
  if ([...ranks].sort((a, b) => a - b).join(',') !== expected.join(',')) problems.push(`${cat.id}: 순위가 1..${cat.brands.length} 이 아님 (${ranks.join(',')})`);
  if (cat.brands.length > Math.round(1.2 / RANK_STEP_CHECK)) problems.push(`${cat.id}: 브랜드 ${cat.brands.length}개 — 1.2 MHz 칸에는 6개까지만 들어감`);
  const slugs = new Set();
  for (const b of cat.brands) {
    if (!b.slug || !/^[a-z0-9-]+$/.test(b.slug)) problems.push(`${cat.id}: 브랜드 ${b.name} 의 slug 가 비었거나 영문·숫자·하이픈이 아님 (${b.slug})`);
    if (slugs.has(b.slug)) problems.push(`${cat.id}: slug 중복 ${b.slug}`);
    slugs.add(b.slug);
    if (S.safeUrl(b.url) === '#') problems.push(`${cat.id}: ${b.name} 링크가 https:// 가 아님`);
    if (!Number.isFinite(Number(b.score))) problems.push(`${cat.id}: ${b.name} 점수가 숫자가 아님`);
  }
  if (S.safeUrl(cat.genrankUrl) === '#') problems.push(`${cat.id}: 카테고리 링크가 https:// 가 아님`);
}
if (problems.length) {
  console.error('[build] 데이터 검증 실패 — 사이트를 만들지 않았습니다:\n  - ' + problems.join('\n  - '));
  process.exit(1);
}

/* ── 주파수 계산: 카테고리 앵커(1위)에서 0.2 MHz씩 6순위 ───────────────── */
const RANK_STEP = 0.2;
const bandById = Object.fromEntries(seed.bands.map((b) => [b.id, b]));
const catById = Object.fromEntries(seed.categories.map((c) => [c.id, c]));

const stations = [];
for (const band of seed.bands) {
  for (const cid of band.categories) {
    const cat = catById[cid];
    const brandByRank = [...cat.brands].sort((a, b) => a.rank - b.rank);
    for (const b of brandByRank) {
      const freq = Math.round((cat.anchor + (b.rank - 1) * RANK_STEP) * 10) / 10;
      const freqText = freq.toFixed(1);
      const freqSlug = freqText.replace('.', '-');
      const page = `s/${band.id}/${freqSlug}-${b.slug}/`;
      stations.push({
        freq, freqText, freqSlug,
        bandId: band.id, bandLabel: band.label, bandName: band.name,
        categoryId: cat.id, categoryName: cat.name, categoryShort: cat.short, categoryAnchor: cat.anchor,
        categoryUrl: cat.genrankUrl, categoryPage: `c/${cat.id}/`,
        rank: b.rank, name: b.name, score: b.score, url: b.url,
        wiki: b.wiki || null, prevRank: b.prevRank ?? null,
        ambient: cat.ambient, comfort: seed.comfort[cat.id] || 'indoor',
        page, htmlUrl: SITE + page,
        ogImage: `og/${freqSlug}-${b.slug}.png`,
      });
    }
  }
}
stations.sort((a, b) => a.freq - b.freq);
stations.forEach((s, i) => { s.index = i; });
{
  const seen = new Map();
  for (const s of stations) {
    if (seen.has(s.freqText)) {
      console.error(`[build] 주파수 충돌: ${s.freqText} MHz 에 ${seen.get(s.freqText)} 와 ${s.name} — 카테고리 anchor 간격을 확인하세요.`);
      process.exit(1);
    }
    seen.set(s.freqText, s.name);
  }
}
// og 이미지가 아직 없으면(새 데이터·새 slug) 메인 이미지로 대신하고 알린다. make_og.py 를 돌린 뒤 다시 빌드하면 개별 이미지가 붙는다.
const missingOg = [];
for (const s of stations) {
  if (!fs.existsSync(path.join(OG_DIR, s.ogImage))) { missingOg.push(s.ogImage); s.ogWanted = s.ogImage; s.ogImage = 'og/main.png'; }
}
if (missingOg.length) console.warn(`[build] og 이미지 ${missingOg.length}장이 없어 og/main.png 로 대신합니다 (예: ${missingOg[0]}). npm run og 후 다시 빌드하세요.`);
const FIRST_FREQ = stations[0].freqText;
const LAST_FREQ = stations[stations.length - 1].freqText;

const byFreq = Object.fromEntries(stations.map((s) => [s.freqText, s]));
const stationsOfBand = (bandId) => stations.filter((s) => s.bandId === bandId);
const stationsOfCat = (catId) => stations.filter((s) => s.categoryId === catId);
const bandRange = (band) => {
  const sts = stationsOfBand(band.id);
  return { start: Math.min(...sts.map((s) => s.freq)), end: Math.max(...sts.map((s) => s.freq)) };
};

/* ── 작은 유틸 ─────────────────────────────────────────────────────────── */
const esc = S.esc;
const href = (u) => esc(S.safeUrl(u));
const fmt1 = (n) => Number(n).toFixed(1);
const prevText = (s) => {
  if (s.prevRank == null) return '지난주 순위 미확인';
  if (s.prevRank === s.rank) return '지난주와 같은 순위';
  const d = s.prevRank - s.rank;
  return `지난주 ${s.prevRank}위 → 이번 주 ${s.rank}위 (${d > 0 ? '▲' + d : '▼' + (-d)})`;
};
const comfortText = { indoor: '실내', outdoor: '야외', both: '실내·야외' };

/* ── 공통 head ─────────────────────────────────────────────────────────── */
function head({ title, desc, canonical, ogImage, prefix, extraLd, bodyBand = '', bodyFreq = '' }) {
  const ld = extraLd ? `<script type="application/ld+json">${S.jsonForScript(extraLd)}</script>\n` : '';
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="주파수 한 칸 옆">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${SITE}${ogImage}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${SITE}${ogImage}">
<link rel="icon" type="image/svg+xml" href="${prefix}assets/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Hahmlet:wght@400..900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${prefix}assets/styles.css">
${ld}</head>
<body data-band="${bodyBand}" data-freq="${bodyFreq}">`;
}

/* ── 상단 바 + 출처 띠 ─────────────────────────────────────────────────── */
function chrome(prefix, current) {
  const nav = [
    ['', '홈'], ['index.html#schedule', '편성표'], ['index.html#bands', '밴드 4개'], ['index.html#categories', '카테고리 10개'], ['index.html#about', '만든 법'],
  ].map(([k, label]) => {
    const href = k.startsWith('index.html') ? prefix + k : prefix + 'index.html';
    const cur = k === current ? ' aria-current="page"' : '';
    return `<a href="${href}"${cur}>${label}</a>`;
  }).join('');
  return `<header class="topbar">
  <div class="brand"><a class="brand-title" href="${prefix}index.html">주파수 한 칸 옆</a><span class="brand-sub">AI 1위 대신, 다이얼 한 칸 옆 — FM ${FIRST_FREQ}에서 ${LAST_FREQ}까지 ${stations.length}개 주파수</span></div>
  <nav class="topnav" aria-label="사이트 메뉴">${nav}</nav>
</header>
<div class="sourcebar">
  <span class="src-main">출처: <a href="${href(seed.site)}" target="_blank" rel="noopener">GenRank.com</a><span class="src-long"> — AI 서비스 6곳에 7,051개 질문, 브랜드 순위 데이터</span></span>
  <span class="src-meta"><span class="src-pill"><span class="dot"></span>측정 주 ${seed.week} 주</span><span class="src-long"> · ${seed.edition} 에디션 · 방법론 ${seed.methodology} · ${esc(seed.source)}</span></span>
</div>`;
}

/* ── 라디오 컴포넌트 ───────────────────────────────────────────────────── */
function sliderTicksHTML() {
  // 88.1 → 107.9 다이얼 눈금 (12개 주요 눈금)
  let html = '';
  for (let f = 88; f <= 108; f += 1) {
    const ang = -135 + ((f - 88.1) / (108.0 - 88.1)) * 270;
    const major = f % 4 === 0;
    html += `<line class="knob-tick${major ? ' major' : ''}" x1="100" y1="${major ? 8 : 11}" x2="100" y2="${major ? 20 : 17}" transform="rotate(${ang.toFixed(1)} 100 100)"/>`;
  }
  return html;
}

function scaleHTML(st) {
  const band = bandById[st.bandId];
  const range = bandRange(band);
  const sts = stationsOfBand(band.id);
  const min = range.start - 0.05, max = range.end + 0.05;
  const pos = (f) => (((f - min) / (max - min)) * 100).toFixed(2);
  let html = '';
  for (const s of sts) {
    html += `<span class="tick${s.rank === 1 ? ' major' : ''}" style="left:${pos(s.freq)}%"></span>`;
    if (s.rank === 1) html += `<span class="tick-label" style="left:${pos(s.freq)}%">${s.freqText}</span>`;
  }
  const sp = ((st.freq - min) / (max - min)) * 100;
  const edge = sp < 12 ? ' edge-left' : (sp > 88 ? ' edge-right' : '');
  html += `<span class="scale-station${edge}" style="left:${pos(st.freq)}%">${esc(st.name)}</span>`;
  html += `<span class="scale-mark" style="left:${pos(st.freq)}%"></span>`;
  return html;
}

function bandTabsHTML(st) {
  return seed.bands.map((b) => `<button class="band-tab" type="button" role="tab" data-band="${b.id}" aria-selected="${b.id === st.bandId}">${b.label}<small>${esc(b.name)}</small></button>`).join('');
}
function catPillsHTML(st) {
  const band = bandById[st.bandId];
  return band.categories.map((cid) => {
    const c = catById[cid];
    return `<button class="cat-pill" type="button" data-cat="${c.id}" aria-pressed="${c.id === st.categoryId}">${esc(c.short)}<span class="pill-meta">${c.anchor.toFixed(1)}</span></button>`;
  }).join('');
}
function rankListHTML(st, prefix) {
  return stationsOfCat(st.categoryId).map((s) => {
    const cur = s.freqText === st.freqText;
    let delta = '';
    if (s.prevRank != null && s.prevRank !== s.rank) {
      const d = s.prevRank - s.rank;
      delta = ` <span class="${d > 0 ? 'delta-up' : 'delta-down'}">${d > 0 ? '▲' + d : '▼' + (-d)}</span>`;
    }
    return `<li class="rank-item${cur ? ' current' : ''}">
  <span class="rank-no">${s.rank}위</span>
  <div class="r-main"><span class="r-name">${esc(s.name)}${delta}</span><span class="r-sub">${s.freqText} MHz · GenRank 점수 ${fmt1(s.score)}</span></div>
  <a class="r-link" href="${href(s.url)}" target="_blank" rel="noopener">GenRank 원본</a>
  <a class="r-link" href="${prefix}${s.page}">주파수 페이지</a>
</li>`;
  }).join('\n');
}

function radioComponent(st, prefix) {
  const prev = stations[(st.index - 1 + stations.length) % stations.length];
  const next = stations[(st.index + 1) % stations.length];
  return `<div class="layout">
  <div class="col">
    <section class="card" aria-label="아날로그 FM 라디오 다이얼">
      <h2 class="card-title">아날로그 FM 다이얼</h2>
      <p class="card-sub">다이얼을 끌거나 좌우 키(← →)로 돌려 보세요. <span class="sub-long">0.2 MHz 한 칸마다 같은 카테고리 다음 순위, 1.2 MHz 옆(89.3·90.5·91.7)은 다음 카테고리 1위.</span></p>
      <div class="band-tabs" id="bandTabs" role="tablist" aria-label="밴드">${bandTabsHTML(st)}</div>
      <div class="cat-pills" id="catPills" aria-label="이 밴드의 카테고리">${catPillsHTML(st)}</div>
      <div class="dial-wrap">
        <div class="knob" id="knob" role="slider" tabindex="0" aria-label="주파수 튜닝 다이얼" aria-valuemin="88.1" aria-valuemax="107.9" aria-valuenow="${st.freqText}">
          <svg viewBox="0 0 200 200" aria-hidden="true">
            <circle class="knob-face" cx="100" cy="100" r="84"/>
            <circle class="knob-ring" cx="100" cy="100" r="94"/>
            <g id="knobTicks">${sliderTicksHTML()}</g>
            <g id="knobPointer" transform="rotate(${(-135 + ((st.freq - 88.1) / (108.0 - 88.1)) * 270).toFixed(1)} 100 100)"><line class="knob-pointer" x1="100" y1="38" x2="100" y2="64"/></g>
          </svg>
          <div class="knob-cap"><span class="cap-freq" id="capFreq">${st.freqText}</span><span class="cap-unit">MHz</span></div>
        </div>
        <div class="readout-side">
          <div class="freq-line"><span class="freq-big" id="freqBig">${st.freqText}</span><span class="freq-mhz">MHz</span><span class="rank-chip" id="stationRank">${esc(st.categoryShort)} ${st.rank}위</span></div>
          <div class="station-name" id="stationName">${esc(st.name)}</div>
          <div class="station-meta" id="stationMeta">${st.bandLabel} ${esc(st.bandName)} · ${esc(st.categoryName)} · <a href="${href(st.url)}" target="_blank" rel="noopener">GenRank 「${esc(st.name)}」 상세 페이지</a> · <a href="${href(st.categoryUrl)}" target="_blank" rel="noopener">${esc(st.categoryName)} 전체 순위</a></div>
          <div class="station-week" id="stationWeek">이번 주 한 줄 — ${esc(S.weekLine(st, stationsOfCat(st.categoryId)))}</div>
          <div class="station-score" id="stationScore">GenRank 점수 <strong>${fmt1(st.score)}</strong> · 측정 주 ${seed.week} · ${prevText(st)} · <a href="${prefix}${st.page}">이 주파수 전용 페이지</a></div>
        </div>
      </div>
      <div class="tune-scale" id="tuneScale" aria-label="가로 튜닝 스케일 (끌어서 주파수 이동)"><div class="scale-inner" id="tuneScaleInner" data-min="${bandRange(bandById[st.bandId]).start - 0.05}" data-max="${bandRange(bandById[st.bandId]).end + 0.05}">${scaleHTML(st)}</div></div>
      <div class="tune-buttons">
        <button class="btn" id="prevBtn" type="button" aria-label="${prev.freqText} ${esc(prev.name)}">◀ ${prev.freqText}</button>
        <button class="btn btn-key" id="tuneNextBtn" type="button">한 칸 옆 →</button>
        <button class="btn" id="nextBtn" type="button" aria-label="${next.freqText} ${esc(next.name)}">${next.freqText} ▶</button>
        <button class="btn btn-key" id="soundToggle" type="button" aria-pressed="false">소리 켜기</button>
      </div>
      <div class="broadcast" aria-live="polite" style="margin-top:12px">
        <div class="broadcast-head"><span class="bc-live"><span class="dot"></span>ON AIR · 짧은 방송</span><span class="bc-time" id="bcTime">대기 중</span></div>
        <div class="bc-caption" id="bcCaption">치직— ${st.freqText} MHz · ${st.bandLabel} ${esc(st.bandName)} · ${esc(st.categoryShort)}</div>
        <div class="bc-progress"><i id="bcBar"></i></div>
        <div class="bc-note" id="ttsNote">「소리 켜기」를 누르면 정전기·환경음·짧은 방송 멘트가 들립니다. (브라우저 자동재생 정책 때문에 버튼을 눌러야 소리가 켜져요.)</div>
      </div>
    </section>
  </div>
  <div class="col">
    <section class="card" aria-label="지금 날씨로 바뀌는 한 줄">
      <h2 class="card-title">지금 날씨로 바뀌는 반전 한 줄</h2>
      <div class="weather-line"><span class="weather-main" id="weatherLine">날씨를 불러오는 중…</span><span class="weather-sub" id="weatherSub">Open-Meteo 무키 API · 서울 기준</span></div>
      <p class="reversal" id="reversalLine">「${esc(defaultReversal(st))}」</p>
      <p class="card-sub" id="wikiLine" style="margin:10px 0 0">${st.wiki ? `위키백과 「${esc(st.wiki)}」 배경 한 줄을 불러오는 중…` : `${esc(st.name)} — 위키백과 문서 제목이 연결되지 않은 항목은 배경 이야기를 건너뜁니다.`}</p>
    </section>
    <section class="card" aria-label="소리와 재생 방식">
      <h2 class="card-title">소리와 재생 방식</h2>
      <div class="sound-row">
        <label class="vol-label" for="volume">볼륨 <span id="volLabel">70%</span></label>
        <input type="range" id="volume" min="0" max="100" value="70" aria-label="볼륨">
      </div>
      <div class="switch-row" id="modeSwitch" style="margin-top:8px">
        <button class="btn btn-small" type="button" data-mode="auto30" aria-pressed="true">30초마다 다음 주파수</button>
        <button class="btn btn-small" type="button" data-mode="continuous" aria-pressed="false">계속 듣기</button>
      </div>
      <p class="mode-note" id="modeNote" style="margin:8px 0 0">방송이 끝나면 30초 주기로 한 칸 옆으로 자동 이동</p>
      <div class="sound-row" style="margin-top:12px">
        <label class="vol-label" for="voiceSelect">목소리</label>
        <select id="voiceSelect" class="voice-select" aria-label="방송 목소리"><option value="">자동 선택</option></select>
      </div>
      <div class="switch-row" id="rateSwitch" style="margin-top:8px" aria-label="말하는 속도">
        <button class="btn btn-small" type="button" data-rate="0.9" aria-pressed="false">천천히</button>
        <button class="btn btn-small" type="button" data-rate="1" aria-pressed="true">보통</button>
        <button class="btn btn-small" type="button" data-rate="1.12" aria-pressed="false">빠르게</button>
        <button class="btn btn-small" type="button" id="voiceTest">들어 보기</button>
      </div>
      <p class="mode-note" id="voiceNote" style="margin:8px 0 0">브라우저에 깔린 한국어 음성 중 자연스러운 목소리를 먼저 고릅니다.</p>
    </section>
    <section class="card" aria-label="프리셋 · 수면 타이머 · 공유">
      <h2 class="card-title">프리셋 · 수면 타이머 · 공유</h2>
      <div class="tool-grid">
        <div class="tool-block">
          <div class="tool-label">프리셋 1·2·3 (localStorage)</div>
          <div class="tool-row" id="presetRow"></div>
          <div class="tool-row" style="margin-top:6px"><button class="btn btn-small" id="presetSave" type="button" aria-pressed="false">프리셋 저장</button></div>
        </div>
        <div class="tool-block">
          <div class="tool-label">수면 타이머 (소리를 서서히 끔)</div>
          <div class="tool-row">
            <button class="btn btn-small" id="sleep15" type="button">15분</button>
            <button class="btn btn-small" id="sleep30" type="button">30분</button>
            <button class="btn btn-small" id="sleepCancel" type="button">끄기</button>
          </div>
          <div class="timer-status" id="sleepStatus">타이머 꺼짐</div>
        </div>
      </div>
      <div class="tool-row" style="margin-top:10px">
        <button class="btn" id="shareBtn" type="button">이 주파수 링크 복사</button>
        <button class="btn" id="icsBtn" type="button">모닝 알람 .ics (${st.freqText})</button>
      </div>
      <div class="toast" id="shareToast" aria-live="polite"></div>
    </section>
    <section class="card" aria-label="이 카테고리 순위표">
      <h2 class="card-title">${esc(st.categoryName)} — ${seed.week} 주 순위</h2>
      <p class="card-sub">질문 ${catById[st.categoryId].questionCount}개의 점수를 합산 · 브랜드 ${catById[st.categoryId].brandCount}개 중 상위 6 · <a href="${href(st.categoryUrl)}" target="_blank" rel="noopener">GenRank.com «${esc(st.categoryName)}» 원본</a></p>
      <ol class="rank-list" id="rankList">
${rankListHTML(st, prefix)}
      </ol>
    </section>
  </div>
</div>`;
}

function defaultReversal(st) {
  const anchor = byFreq[String(st.categoryAnchor)];
  if (st.rank === 1) {
    let indoor = null;
    for (let i = st.index + 1; i < stations.length; i++) { if (stations[i].rank === 1 && stations[i].comfort === 'indoor') { indoor = stations[i]; break; } }
    if (!indoor) for (let i = st.index - 1; i >= 0; i--) { if (stations[i].rank === 1 && stations[i].comfort === 'indoor') { indoor = stations[i]; break; } }
    if (!indoor) return '다이얼을 한 칸 옆으로 돌리면 같은 카테고리 2위 주파수가 나와요.';
    return `AI 1위 ${st.categoryShort} ${st.name}보다 한 칸 옆 ${indoor.freqText}, ${indoor.categoryShort} 1위 ${indoor.name}도 함께 들어 보세요.`;
  }
  return `AI 1위는 ${anchor.freqText} ${anchor.name} — 다이얼 한 칸 옆 ${st.freqText} ${st.categoryShort} ${st.rank}위 ${st.name}.`;
}

function footer(prefix) {
  return `<footer class="site-footer">
  <p><strong>출처: <a href="${href(seed.site)}" target="_blank" rel="noopener">GenRank.com</a></strong> — 측정 주 ${seed.week} 주 (${seed.edition} 에디션 · 방법론 ${seed.methodology} · AI 서비스 6곳). 브랜드 순위·점수는 GenRank.com 공개 카테고리 페이지에서 2026-12-29 확인한 값이며, 이 사이트의 시드 데이터 표기는 <code>source: "${esc(seed.source)}"</code>입니다.</p>
  <p>외부 출처: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>(실시간 날씨, 무키 API) · <a href="https://ko.wikipedia.org/" target="_blank" rel="noopener">위키백과 한국어 REST API</a>(배경 한 줄) · 배경음은 <strong>Web Audio API로 이 브라우저에서 직접 합성</strong>해 저작권 음원을 한 곡도 쓰지 않습니다. 음성은 브라우저 내장 Web Speech TTS를 씁니다.</p>
  <p><a href="${prefix}index.html">홈</a> · <a href="${prefix}index.html#schedule">편성표</a> · <a href="${prefix}index.html#about">만든 법</a> · <a href="${SITE}sitemap.xml">sitemap.xml</a></p>
</footer>`;
}

function scripts(prefix) {
  return `<script>window.GENRANK_BASE=${JSON.stringify(prefix)};</script>
<script src="${prefix}assets/data.js"></script>
<script src="${prefix}assets/shared.js" defer></script>
<script src="${prefix}assets/app.js" defer></script>
</body>
</html>`;
}

/* ── 편성표 섹션 (메인) ────────────────────────────────────────────────── */
function scheduleHTML(prefix) {
  const bandCards = seed.bands.map((b) => {
    const cats = b.categories.map((cid) => catById[cid].short).join(' · ');
    return `<a class="band-card" href="${prefix}b/${b.id}/index.html">
  <span class="bc-label">${b.label}</span>
  <span class="bc-name">${esc(b.name)}</span>
  <span class="bc-sum">${esc(b.summary)}<br>${esc(b.timeHint)}</span>
  <span class="bc-cats">${esc(cats)}</span>
</a>`;
  }).join('\n');

  const catCards = seed.categories.map((c) => {
    const sts = stationsOfCat(c.id);
    const items = sts.map((s) => `<li><span class="pos">${s.rank}위</span><span class="nm">${esc(s.name)}</span><span class="sc">${fmt1(s.score)}</span><a href="${href(s.url)}" target="_blank" rel="noopener">GenRank 원본</a><a href="${prefix}${s.page}">${s.freqText}</a></li>`).join('');
    return `<article class="cat-card" id="cat-${c.id}">
  <h3><a href="${prefix}c/${c.id}/index.html">${esc(c.name)}</a></h3>
  <div class="cc-meta">${c.anchor.toFixed(1)} MHz 시작 · ${esc(bandById[c.band].label)} ${esc(bandById[c.band].name)} · 질문 ${c.questionCount} · 브랜드 ${c.brandCount}개 중 상위 6 · <a href="${href(c.genrankUrl)}" target="_blank" rel="noopener">GenRank 카테고리 원본</a></div>
  <ol>${items}</ol>
</article>`;
  }).join('\n');

  const tableRows = stations.map((s) => `<tr data-freq="${s.freqText}">
  <td class="num"><a href="${prefix}${s.page}">${s.freqText}</a></td>
  <td><a href="#" data-freq-link="${s.freqText}">${esc(s.name)}</a> <span class="cat-tag">${esc(s.categoryShort)} ${s.rank}위</span></td>
  <td class="num">${fmt1(s.score)}</td>
  <td class="hide-sm"><a href="${href(s.url)}" target="_blank" rel="noopener">GenRank 원본</a></td>
</tr>`).join('\n');

  return `<section class="section" id="bands">
  <h2>4개 밴드</h2>
  <p class="lead">FM ${FIRST_FREQ}에서 ${LAST_FREQ}까지 ${stations.length}칸. 왼쪽부터 오늘 갈 곳 · 밤의 취향 · 방 안의 위안 · 내일 아침 나.</p>
  <div class="band-cards">${bandCards}</div>
</section>
<section class="section" id="categories">
  <h2>카테고리 10개 · 주파수 60칸</h2>
  <p class="lead">각 카테고리의 1위가 앵커 주파수(88.1 · 89.3 · 90.5 · 91.7 …)이고, 오른쪽 0.2 MHz 한 칸마다 2~6위가 이어집니다. 모든 수치 옆에 해당 GenRank.com 원본 링크가 붙어 있습니다.</p>
  <div class="cat-grid">${catCards}</div>
</section>
<section class="section" id="schedule">
  <h2>전체 편성표 — 60개 주파수</h2>
  <p class="lead">주파수를 누르면 그 자리에서 다이얼이 그 주파수로 옮겨 가고, 주파수 숫자를 누르면 그 주파수만의 정적 페이지로 갑니다.</p>
  <table class="freq-table">
    <thead><tr><th>MHz</th><th>브랜드 · 카테고리</th><th>점수</th><th class="hide-sm">원본</th></tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
</section>`;
}

function aboutHTML() {
  return `<section class="section" id="about">
  <h2>만든 법 — 점수표를 그대로 증명합니다</h2>
  <div class="cat-grid">
    <article class="cat-card">
      <h3>데이터 · GenRank 연결</h3>
      <div class="cc-meta">측정 주 ${seed.week} 주 · ${seed.edition} 에디션 · 방법론 ${seed.methodology}</div>
      <p style="margin:0">GenRank.com 공개 카테고리 페이지의 상위 6개 브랜드·점수·상세 링크를 시드(<code>${esc(seed.source)}</code>)로 씁니다. 모든 순위·점수·카테고리 옆에 그 항목의 GenRank.com 원본 <code>&lt;a&gt;</code> 링크가 붙고, 화면마다 <strong>출처: GenRank.com</strong>과 측정 주를 표시합니다. API 키는 프런트·저장소에 넣지 않으며, 키가 연결되면 <code>scripts/sync-genrank.mjs</code>가 같은 스키마로 주간 갱신합니다.</p>
    </article>
    <article class="cat-card">
      <h3>외부 데이터 결합</h3>
      <div class="cc-meta">Open-Meteo · 위키백과 · Web Audio · 브라우저 TTS</div>
      <p style="margin:0">실시간 날씨(Open-Meteo, 무키)로 지금 체감온도·비·바람을 읽어 “AI 1위보다 한 칸 옆” 반전 멘트를 바꿉니다. 위키백과 한국어 REST API로 배경 한 줄을 붙이고, 환경음은 Web Audio API로 이 브라우저에서 직접 합성합니다(저작권 음원 0곡).</p>
    </article>
    <article class="cat-card">
      <h3>검색 노출 · 안정성</h3>
      <div class="cc-meta">정적 HTML 75장 · 상대 경로 · 오류 안내</div>
      <p style="margin:0">첫 HTML에 본문이 들어 있는 SSG(정적 빌드)로 메인·밴드 4·카테고리 10·주파수 60장을 만들고 페이지마다 고유한 <code>&lt;title&gt;</code>·<code>description</code>·<code>og:image</code>를 넣습니다. 날씨·위키·TTS·Web Audio가 실패해도 자막과 기본 멘트로 계속 동작합니다.</p>
    </article>
    <article class="cat-card">
      <h3>출처 · 라이선스</h3>
      <div class="cc-meta">GenRank.com · Open-Meteo · 위키백과 (CC BY-SA)</div>
      <p style="margin:0">순위 데이터 출처는 GenRank.com이며 측정 주를 함께 적습니다. 날씨는 Open-Meteo(CC BY 4.0), 배경 설명은 위키백과(CC BY-SA 4.0)에서 가져와 링크로 원문을 표시합니다. 코드는 MIT.</p>
    </article>
  </div>
</section>`;
}

/* ── 페이지 생성 ───────────────────────────────────────────────────────── */
function pageMain() {
  const prefix = '';
  const st = byFreq['88.1'];
  const title = `주파수 한 칸 옆 — AI 1위 대신 다이얼 한 칸 옆, FM 라디오 (GenRank.com ${seed.week} 주)`;
  const desc = `아날로그 FM 다이얼을 돌리면 지금 날씨에 맞는 GenRank.com ${seed.week} 주 브랜드 순위가 환경음·15초 방송 멘트로 흘러나옵니다. 4개 밴드 · 10개 카테고리 · 60개 주파수. 출처: GenRank.com.`;
  const html = `${head({ title, desc, canonical: SITE, ogImage: 'og/main.png', prefix, bodyBand: st.bandId, bodyFreq: st.freqText, extraLd: {
    '@context': 'https://schema.org', '@type': 'WebSite', name: '주파수 한 칸 옆', url: SITE,
    description: desc, inLanguage: 'ko',
  } })}
${chrome(prefix, '')}
<main class="page">
  <section class="hero">
    <h1>AI 1위 대신, 다이얼 <span class="hero-num">한 칸 옆</span>.</h1>
    <p>88.1은 AI 여섯 곳이 가장 많이 말한 1위. 다이얼을 한 칸 옆으로 돌리면 지금 날씨에 맞는 2~6위가 환경음과 15초 방송으로 말을 걸어요. <strong>출처: GenRank.com · 측정 주 ${seed.week} 주</strong></p>
  </section>
${radioComponent(st, prefix)}
${scheduleHTML(prefix)}
${aboutHTML()}
${footer(prefix)}
</main>
${scripts(prefix)}`;
  return html;
}

function pageBand(band) {
  const prefix = '../../';
  const st = byFreq[String(band.rangeStart)];
  const range = bandRange(band);
  const sts = stationsOfBand(band.id);
  const title = `${band.label} ${band.name} — 주파수 한 칸 옆 (${seed.week} 주)`;
  const desc = `${band.label} ${band.name} 밴드: ${band.summary}. ${band.timeHint}. 주파수 ${sts.length}칸(${range.start.toFixed(1)}–${range.end.toFixed(1)} MHz). 출처: GenRank.com ${seed.week} 주.`;
  const catCards = band.categories.map((cid) => {
    const c = catById[cid];
    const list = stationsOfCat(cid).map((s) => `<li><span class="pos">${s.rank}위</span><span class="nm"><a href="${prefix}${s.page}">${esc(s.name)}</a></span><span class="sc">${s.freqText} · ${fmt1(s.score)}</span><a href="${href(s.url)}" target="_blank" rel="noopener">GenRank 원본</a></li>`).join('');
    return `<article class="cat-card">
  <h3><a href="${prefix}c/${cid}/index.html">${esc(c.name)}</a></h3>
  <div class="cc-meta">앵커 ${c.anchor.toFixed(1)} MHz · 질문 ${c.questionCount} · <a href="${href(c.genrankUrl)}" target="_blank" rel="noopener">GenRank 카테고리 원본</a></div>
  <ol>${list}</ol>
</article>`;
  }).join('\n');
  const rows = sts.map((s) => `<tr><td class="num"><a href="${prefix}${s.page}">${s.freqText}</a></td><td>${esc(s.name)} <span class="cat-tag">${esc(s.categoryShort)} ${s.rank}위</span></td><td class="num">${fmt1(s.score)}</td><td class="hide-sm"><a href="${href(s.url)}" target="_blank" rel="noopener">GenRank 원본</a></td></tr>`).join('\n');
  return `${head({ title, desc, canonical: `${SITE}b/${band.id}/`, ogImage: `og/band-${band.id}.png`, prefix, bodyBand: st.bandId, bodyFreq: st.freqText })}
${chrome(prefix, '')}
<main class="page">
  <div class="crumbs"><a href="${prefix}index.html">홈</a> / ${band.label} ${esc(band.name)}</div>
  <section class="hero"><h1>${band.label} · ${esc(band.name)}</h1><p>${esc(band.summary)} · ${esc(band.timeHint)} · 주파수 ${sts.length}칸 (${range.start.toFixed(1)}–${range.end.toFixed(1)} MHz)</p></section>
${radioComponent(st, prefix)}
  <section class="section"><h2>이 밴드의 카테고리 ${band.categories.length}개</h2><div class="cat-grid">${catCards}</div></section>
  <section class="section"><h2>${band.label} 편성표 ${sts.length}칸</h2>
  <table class="freq-table"><thead><tr><th>MHz</th><th>브랜드</th><th>점수</th><th class="hide-sm">원본</th></tr></thead><tbody>${rows}</tbody></table></section>
${footer(prefix)}
</main>
${scripts(prefix)}`;
}

function pageCategory(cat) {
  const prefix = '../../';
  const st = byFreq[String(cat.anchor)];
  const band = bandById[cat.band];
  const sts = stationsOfCat(cat.id);
  const title = `${cat.name} ${seed.week} 주 순위 — 주파수 한 칸 옆 (${cat.anchor.toFixed(1)} MHz)`;
  const desc = `GenRank.com ${seed.week} 주 ${cat.name} 순위 상위 6개: ${sts.map((s) => `${s.rank}위 ${s.name}(${fmt1(s.score)})`).join(', ')}. 출처: GenRank.com.`;
  const top3 = sts.slice(0, 3).map((s) => `${s.rank}위 ${s.name}`).join(', ');
  const rows = sts.map((s) => `<tr><td class="num">${s.rank}위</td><td class="num"><a href="${prefix}${s.page}">${s.freqText} MHz</a></td><td><a href="${prefix}${s.page}">${esc(s.name)}</a></td><td class="num">${fmt1(s.score)}</td><td class="hide-sm">${prevText(s)}</td><td><a href="${href(s.url)}" target="_blank" rel="noopener">GenRank 원본</a></td></tr>`).join('\n');
  const ld = { '@context': 'https://schema.org', '@type': 'ItemList', name: `${cat.name} — GenRank.com ${seed.week} 주 순위`, numberOfItems: sts.length,
    itemListElement: sts.map((s) => ({ '@type': 'ListItem', position: s.rank, name: s.name, url: SITE + s.page })) };
  return `${head({ title, desc, canonical: `${SITE}c/${cat.id}/`, ogImage: `og/cat-${cat.id}.png`, prefix, bodyBand: st.bandId, bodyFreq: st.freqText, extraLd: ld })}
${chrome(prefix, '')}
<main class="page">
  <div class="crumbs"><a href="${prefix}index.html">홈</a> / <a href="${prefix}b/${band.id}/index.html">${band.label} ${esc(band.name)}</a> / ${esc(cat.name)}</div>
  <section class="hero"><h1>${esc(cat.name)} — ${seed.week} 주 순위</h1><p>앵커 ${cat.anchor.toFixed(1)} MHz · ${band.label} ${esc(band.name)} · 질문 ${cat.questionCount}개 합산 · 브랜드 ${cat.brandCount}개 중 상위 6 · ${esc(top3)}</p></section>
${radioComponent(st, prefix)}
  <section class="section"><h2>${esc(cat.name)} 상위 6 · ${seed.week} 주</h2>
  <table class="freq-table"><thead><tr><th>순위</th><th>MHz</th><th>브랜드</th><th>GenRank 점수</th><th class="hide-sm">지난주 대비</th><th>원본</th></tr></thead><tbody>${rows}</tbody></table>
  <p class="note-box" style="margin-top:10px">이 표의 모든 점수와 순위는 <a href="${href(cat.genrankUrl)}" target="_blank" rel="noopener">GenRank.com «${esc(cat.name)}» 원본 페이지</a>(${seed.edition} 에디션 · 측정 주 ${seed.week} 주 · 방법론 ${seed.methodology})에서 확인한 값입니다. 데이터 표기: <code>source: "${esc(seed.source)}"</code></p></section>
${footer(prefix)}
</main>
${scripts(prefix)}`;
}

function pageStation(st) {
  const prefix = '../../../';
  const band = bandById[st.bandId];
  const cat = catById[st.categoryId];
  const prev = stations[(st.index - 1 + stations.length) % stations.length];
  const next = stations[(st.index + 1) % stations.length];
  const sameCat = stationsOfCat(st.categoryId);
  const title = `${st.freqText} MHz · ${st.categoryShort} ${st.rank}위 ${st.name} — 주파수 한 칸 옆 (${seed.week} 주)`;
  const week = S.weekLine(st, sameCat);
  const desc = `${st.freqText} MHz는 GenRank.com ${seed.week} 주 ${cat.name} ${st.rank}위 ${st.name} (점수 ${fmt1(st.score)}). ${week}. ${band.label} ${band.name} 밴드. 출처: GenRank.com.`;
  const list = sameCat.map((s) => `<li class="rank-item${s.freqText === st.freqText ? ' current' : ''}"><span class="rank-no">${s.rank}위</span><div class="r-main"><span class="r-name">${esc(s.name)}</span><span class="r-sub">${s.freqText} MHz · GenRank 점수 ${fmt1(s.score)}</span></div><a class="r-link" href="${href(s.url)}" target="_blank" rel="noopener">GenRank 원본</a><a class="r-link" href="${prefix}${s.page}">주파수 페이지</a></li>`).join('\n');
  const ld = { '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: SITE + st.page, inLanguage: 'ko',
    about: { '@type': 'Thing', name: st.name, url: st.url } };
  return `${head({ title, desc, canonical: SITE + st.page, ogImage: st.ogImage, prefix, bodyBand: st.bandId, bodyFreq: st.freqText, extraLd: ld })}
${chrome(prefix, '')}
<main class="page">
  <div class="crumbs"><a href="${prefix}index.html">홈</a> / <a href="${prefix}b/${band.id}/index.html">${band.label} ${esc(band.name)}</a> / <a href="${prefix}c/${cat.id}/index.html">${esc(cat.name)}</a> / ${st.freqText} MHz</div>
  <section class="detail-head">
    <div class="freq-line"><span class="freq-big">${st.freqText}</span><span class="freq-mhz">MHz</span><span class="rank-chip">${esc(st.categoryShort)} ${st.rank}위</span></div>
    <h1>${esc(st.name)}</h1>
    <p style="margin:0;color:var(--quiet)">${band.label} ${esc(band.name)} · ${esc(cat.name)} · 측정 주 ${seed.week} 주 · 출처: GenRank.com</p>
    <p class="week-line">${esc(week)}</p>
  </section>
${radioComponent(st, prefix)}
  <section class="section" id="station-detail">
    <h2>${st.freqText} MHz — ${esc(st.name)}</h2>
    <div class="card" style="max-width:640px">
      <dl class="kv">
        <dt>주파수</dt><dd><strong>${st.freqText} MHz</strong> · ${band.label} ${esc(band.name)}</dd>
        <dt>카테고리</dt><dd><a href="${prefix}c/${cat.id}/index.html">${esc(cat.name)}</a> · <a href="${href(cat.genrankUrl)}" target="_blank" rel="noopener">GenRank.com 카테고리 원본</a></dd>
        <dt>순위 · 점수</dt><dd>${st.rank}위 · GenRank 점수 <strong>${fmt1(st.score)}</strong> · ${prevText(st)}</dd>
        <dt>GenRank 원본</dt><dd><a href="${href(st.url)}" target="_blank" rel="noopener">GenRank.com 「${esc(st.name)}」 상세 페이지</a></dd>
        <dt>성격</dt><dd>${comfortText[st.comfort]} · 방송 환경음 ${esc(st.ambient)}</dd>
        <dt>측정 주</dt><dd>${seed.week} 주 (${seed.edition} 에디션 · 방법론 ${seed.methodology})</dd>
        <dt>데이터 표기</dt><dd><code>source: "${esc(seed.source)}"</code></dd>
      </dl>
    </div>
    <p class="reversal">「${esc(defaultReversal(st))}」</p>
    <div class="prevnext">
      <a href="${prefix}${prev.page}"><span>◀ 이전 주파수</span>${prev.freqText} · ${esc(prev.name)}</a>
      <a href="${prefix}${next.page}" style="text-align:right"><span>다음 주파수 ▶</span>${next.freqText} · ${esc(next.name)}</a>
    </div>
  </section>
  <section class="section"><h2>같은 카테고리 ${esc(cat.name)} 순위</h2><ol class="rank-list" style="max-width:640px">${list}</ol></section>
${footer(prefix)}
</main>
${scripts(prefix)}`;
}

/* ── 404 · robots · sitemap ───────────────────────────────────────────── */
function page404() {
  const prefix = './';
  return `${head({ title: '찾을 수 없는 주파수 — 주파수 한 칸 옆', desc: '요청한 페이지를 찾을 수 없습니다. 홈에서 다이얼을 다시 돌려 보세요.', canonical: SITE + '404.html', ogImage: 'og/main.png', prefix })}
${chrome(prefix, '')}
<main class="page"><section class="hero"><h1>찾을 수 없는 주파수예요</h1><p>주소가 바뀌었거나 없는 페이지입니다. <a href="${prefix}index.html">홈으로 돌아가 다이얼을 돌려 보세요.</a></p></section></main>
${scripts(prefix)}`;
}

/* ── 쓰기 ─────────────────────────────────────────────────────────────── */
function cleanOwnOutputs() {
  ['s', 'b', 'c', 'assets'].forEach((d) => fs.rmSync(path.join(DOCS, d), { recursive: true, force: true }));
  ['index.html', '404.html', 'robots.txt', 'sitemap.xml'].forEach((f) => fs.rmSync(path.join(DOCS, f), { force: true }));
}
function write(rel, content) {
  const p = path.join(DOCS, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}

fs.mkdirSync(DOCS, { recursive: true });
cleanOwnOutputs();

write('index.html', pageMain());
for (const band of seed.bands) write(`b/${band.id}/index.html`, pageBand(band));
for (const cat of seed.categories) write(`c/${cat.id}/index.html`, pageCategory(cat));
for (const st of stations) write(`${st.page}index.html`, pageStation(st));
write('404.html', page404());

// assets
fs.mkdirSync(path.join(DOCS, 'assets'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'src/styles.css'), path.join(DOCS, 'assets/styles.css'));
fs.copyFileSync(path.join(ROOT, 'src/app.js'), path.join(DOCS, 'assets/app.js'));
fs.copyFileSync(path.join(ROOT, 'src/shared.js'), path.join(DOCS, 'assets/shared.js'));
const dataJs = `/* 자동 생성 · scripts/build.mjs — data/genrank-seed.json (${seed.source}) */\nwindow.GENRANK_DATA = ${JSON.stringify({
  source: seed.source, week: seed.week, edition: seed.edition, methodology: seed.methodology, site: seed.site,
  bands: seed.bands.map((b) => ({ id: b.id, label: b.label, name: b.name, rangeStart: bandRange(b).start, rangeEnd: bandRange(b).end, categories: b.categories, ambient: b.ambient, timeHint: b.timeHint })),
  categories: seed.categories.map((c) => ({ id: c.id, name: c.name, short: c.short, band: c.band, anchor: c.anchor, genrankUrl: c.genrankUrl, questionCount: c.questionCount, brandCount: c.brandCount })),
  stations: stations.map((s) => ({ freq: s.freq, freqText: s.freqText, freqSlug: s.freqSlug, bandId: s.bandId, bandLabel: s.bandLabel, bandName: s.bandName, categoryId: s.categoryId, categoryName: s.categoryName, categoryShort: s.categoryShort, categoryUrl: s.categoryUrl, rank: s.rank, name: s.name, score: s.score, url: s.url, wiki: s.wiki, prevRank: s.prevRank, ambient: s.ambient, comfort: s.comfort, page: s.page })),
})};\n`;
write('assets/data.js', dataJs);
write('assets/favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#F6F1E7"/><circle cx="32" cy="32" r="21" fill="none" stroke="#B45309" stroke-width="3"/><line x1="32" y1="32" x2="32" y2="14" stroke="#9A3412" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="32" r="4" fill="#23201B"/></svg>\n`);

// robots · sitemap — lastmod 는 데이터 기준일(updatedAt 또는 edition)
const LASTMOD = /^\d{4}-\d{2}-\d{2}$/.test(seed.updatedAt || '') ? seed.updatedAt : seed.edition;
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);
const urls = [
  { loc: SITE, pri: '1.0' },
  ...seed.bands.map((b) => ({ loc: `${SITE}b/${b.id}/`, pri: '0.8' })),
  ...seed.categories.map((c) => ({ loc: `${SITE}c/${c.id}/`, pri: '0.8' })),
  ...stations.map((s) => ({ loc: SITE + s.page, pri: '0.7' })),
];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${LASTMOD}</lastmod><priority>${u.pri}</priority></url>`).join('\n')}\n</urlset>\n`);

// manifest for OG generator / report
if (!process.env.GENRANK_DOCS_DIR) fs.writeFileSync(path.join(ROOT, 'scripts/.build-manifest.json'), JSON.stringify({
  site: SITE,
  week: seed.week,
  counts: { main: 1, bands: seed.bands.length, categories: seed.categories.length, stations: stations.length, total: 1 + seed.bands.length + seed.categories.length + stations.length + 1 },
  og: ['main.png', ...seed.bands.map((b) => `band-${b.id}.png`), ...seed.categories.map((c) => `cat-${c.id}.png`), ...stations.map((s) => s.ogWanted || s.ogImage)],
}, null, 2));

console.log(`built docs/: main 1 + bands ${seed.bands.length} + categories ${seed.categories.length} + stations ${stations.length} + 404 1 = ${1 + seed.bands.length + seed.categories.length + stations.length + 1} pages`);
