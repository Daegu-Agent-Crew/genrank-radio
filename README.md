# 주파수 한 칸 옆 — FM 88.1에서 105.3까지 60칸, AI 1위 대신 다이얼 한 칸 옆

**GenRank.com 개발·영상 공모전 2027 · 개발 트랙 출품작 (v0.2)**

- 배포: <https://daegu-agent-crew.github.io/genrank-radio/>
- 저장소: <https://github.com/Daegu-Agent-Crew/genrank-radio>
- 데이터 출처: **출처: GenRank.com** · 측정 주 **2026-53 주** (2026-12-27 에디션 · 방법론 v7.3 · AI 서비스 6곳)

![데스크톱 1280×800 실제 화면](docs/desktop-v01.png)

![모바일 390×844 실제 화면](docs/mobile-v01.png)

---

## 1. 무엇인지

**아날로그 FM 라디오 다이얼 하나로 GenRank.com 주간 브랜드 순위를 "소리와 손맛"으로 번역한 웹 라디오입니다.**

- **첫 3초 와우** — 웜 페이퍼 바탕 위 둥근 아날로그 다이얼. 손가락으로 돌리면 `치직—` 정전기 잡음이 사라지고 맑은 `띡` 튜닝음이 울린 뒤, 그 장소 성격의 환경음(카페 웅성거림 · 온천 물소리 · LP 지직 + 재즈 화음 · 나뭇잎 바람 · 시계 초침)이 페이드인됩니다. 환경음은 **Web Audio API로 브라우저에서 직접 합성**하므로 저작권 음원은 0곡입니다.
- **주파수 규칙** — `88.1`은 AI 여섯 곳이 가장 많이 말한 1위. 오른쪽으로 0.2 MHz 한 칸 옆(`88.3`·`88.5`…)은 같은 카테고리 2~6위, 1.2 MHz 옆(`89.3`·`90.5`·`91.7`)은 다음 카테고리의 1위입니다.
  - 4개 밴드 `FM 88–92 오늘 갈 곳` · `FM 93–97 밤의 취향` · `FM 98–102 방 안의 위안` · `FM 103–107 내일 아침 나`
  - 10개 카테고리: 카페 · 사우나 · 동네 · 사교 / K-드라마 · 재즈 / 식물 · 수면용품 / 학습 · 철학 → **주파수 60칸**
- **짧은 방송(약 20초) + 반전 멘트** — 시그널 → 시간대 인사(`저녁 7시, 오늘 갈 곳 밴드.`) → 순위 한 줄(앞뒤 순위와 점수 차, 지난주 대비 움직임) → **실시간 날씨(Open-Meteo, 무키)로 바뀌는 반전 멘트** → 다음 주파수 예고 → 30초 주기로 자동 이동(계속 듣기 토글). 음성은 브라우저 내장 Web Speech TTS(한국어), 미지원이면 자막으로 계속 재생합니다.
  - **목소리**: 문장 단위로 끊어 차례로 읽고(앞 문장이 잘리지 않음), 읽는 동안 환경음을 살짝 줄입니다. 기기에 있는 한국어 음성 중 자연스러운 음성(Edge Natural · Apple 고품질 · Google)을 먼저 고르고, 목소리와 속도(천천히·보통·빠르게)를 직접 바꿀 수 있습니다(localStorage). `GenRank`→`젠랭크`, `-5.0℃`→`영하 5도`, `MHz`→`메가헤르츠`처럼 읽기용 문장을 따로 만듭니다.
  - 예: `지금 서울 체감 -5.0℃ · 맑음. AI 1위 카페 컴포즈커피보다 한 칸 옆 89.3 사우나 1위 스플라스 리솜이 지금 날씨에 맞아요.`
- **머문 사람을 위한 것들** — 프리셋 1·2·3(localStorage) · 수면 타이머 15/30분(소리를 서서히 끔) · 한국 시간 아침 7시 `.ics` 모닝 알람 다운로드(어느 나라 캘린더에서도 같은 순간) · `?band=…&fm=…` 링크 복사 공유 · 위키백과 배경 한 줄.
- **모든 수치 옆에 GenRank.com 원본 링크** — 순위표의 각 브랜드·점수 옆에 그 브랜드의 GenRank.com 상세 페이지(`/ko-kr/e/…`)와 카테고리 원본 페이지(`/ko-kr/c/…`)로 가는 `<a>`가 붙습니다. 화면마다 **출처: GenRank.com**과 **측정 주 2026-53 주**를 표시합니다.

### 심사표 8항목 대응 (1차 80점)

| 항목 | 이 작품의 대응 |
|---|---|
| 독창성 | 상위권에 없던 '소리/라디오' — 아날로그 다이얼 + 절차적 환경음 + 짧은 FM 방송. 대시보드·챗봇·AI 비교 리포트가 아님 |
| 데이터 새 쓰임 | GenRank 순위 → **주파수 눈금·방송 멘트·환경음**으로 번역. Open-Meteo 실시간 날씨·위키백과·`.ics`·수면 타이머와 결합 |
| 사용자와 문제 | "AI 1위가 지금 날씨·시간대에 맞나?" — 지금 체감 -5℃면 88.1 카페 1위보다 한 칸 옆 89.3 사우나 1위 |
| 핵심 기능 | 다이얼 드래그(터치·마우스)·가로 스케일 드래그·좌우 키·한 칸 옆 버튼, 밴드 4·카테고리 10·주파수 60, 프리셋·타이머·.ics·공유·TTS·Web Audio |
| 디자인·만듦새 | `D · 웜 페이퍼 시트` — 바탕 `#F6F1E7` · 잉크 `#23201B` · 황동 `#B45309` / 주황 `#9A3412`, Pretendard + Hahmlet + 모노스페이스 숫자. 그라데이션·이모지 아이콘·왼쪽 색 띠·KPI 격자·빈말 문구 0개. 모바일/데스크톱 실제 캡처와 폭별 측정표를 이 README에 첨부 |
| 검색 노출 | 정적 HTML 75장(메인 1 + 밴드 4 + 카테고리 10 + 주파수 60, + 404)에 본문이 첫 HTML부터 들어 있는 SSG. 페이지마다 고유 `<title>`·`<meta name="description">`·`og:image`·`canonical`. `robots.txt` 허용, `noindex` 없음, `sitemap.xml` 75 URL |
| GenRank.com 연결 | 모든 순위·점수·카테고리 옆 원본 링크, 화면마다 `출처: GenRank.com` + 측정 주 `2026-53 주`, 빌드 타임 캐시 JSON(`data/genrank-seed.json`, `source: "genrank-2026-w53-seed"`) + 주간 갱신 스크립트 `scripts/sync-genrank.mjs` |
| 안정성 | API 키를 프런트·저장소에 0건. 날씨 실패 → 정직한 기본 멘트, 위키 실패 → 건너뜀, TTS 미지원 → 자막 안내, Web Audio 미지원 → 자막-only 안내, 느림 → 로딩 문구, 없는 주소 → `404.html` |

---

## 2. 실행 방법

의존성 0 — Node 18+ (빌드)와 아무 정적 서버면 됩니다.

```bash
# 1) 정적 사이트 빌드 → docs/
node scripts/build.mjs

# 2) og:image 75장 다시 만들기 (선택, Python Pillow)
python3 scripts/make_og.py

# 3) 로컬 확인
cd docs && python3 -m http.server 8137
# → http://127.0.0.1:8137/index.html  (?band=fm-93-97&fm=94.3 처럼 바로 열 수도 있음)

# 4) 테스트 (의존성 0, Node 22 권장) — 공용 함수 · 동기화 정규화 · 빌드 산출물 · app.js 연기 테스트
npm test

# 5) 로컬 검증 + 실제 화면 캡처 (Playwright, 선택)
python3 scripts/verify_local.py http://127.0.0.1:8137
```

### 저장소 구조

```
data/genrank-seed.json      2026-53 주 공개 카테고리 10곳의 상위 6개 브랜드·점수·상세 링크 (source: "genrank-2026-w53-seed")
data/genrank-live.json      (선택) sync-genrank.mjs 가 API 키로 받아 만든 라이브 데이터 — 있으면 빌드가 시드보다 먼저 읽음
scripts/build.mjs           정적 빌더 (의존성 0) → docs/ 에 75장 + assets/data.js + robots.txt + sitemap.xml + 404.html
scripts/sync-genrank.mjs    GenRank API 동기화 (키는 환경 변수 GENRANK_API_KEY 에서만 읽음)
scripts/make_og.py          og:image 75장 생성 (Pillow)
scripts/verify_local.py     로컬 서버 검증 · 스크린샷 · 내부 링크/메타 전수 검사
src/styles.css              웜 페이퍼 시트 토큰 + 반응형 스타일
src/app.js                  다이얼 · Web Audio · TTS · 날씨 · 위키 · 프리셋 · 타이머 · .ics · 공유
src/shared.js               브라우저·빌드·테스트가 같이 쓰는 순수 함수 (이스케이프 · https 링크 검사 · .ics · 읽기용 문장 · 음성 고르기 · 이번 주 한 줄)
tests/*.test.mjs            node --test 테스트 (CI 에서도 실행)
docs/                       GitHub Pages 배포 루트 (정적 산출물 + 스크린샷 + og/)
```

### GenRank API 키가 발급되면 (실연동 교체)

```bash
GENRANK_API_KEY=****** node scripts/sync-genrank.mjs      # data/genrank-live.json 생성
node scripts/build.mjs                                    # 빌드가 live 데이터를 시드보다 먼저 읽음
```

- 키는 `GENRANK_API_KEY` 환경 변수로만 받고 저장소·프런트엔드·빌드 산출물 어디에도 쓰지 않습니다.
- `GENRANK_API_BASE` 로 엔드포인트를 바꿀 수 있습니다(기본 `https://api.genrank.com/v1`, 공모전 페이지에는 아직 API 경로가 공개되지 않아 운영진 안내에 맞춰 지정). `--dry-run` 으로 요청 URL만 먼저 확인할 수 있습니다.
- 응답 필드 이름이 달라도 버티도록 `name/brand`, `rank/position`, `score/points` 별칭을 정규화하고, 카테고리 하나라도 실패하면 경고를 남기고 그 카테고리만 시드 값을 유지합니다(일부만 받으면 `source: "genrank-api-live-partial"`, 하나도 못 받으면 파일을 쓰지 않음).
- 순위는 다시 1..6 으로 매겨 동순위·빈 순위가 와도 주파수가 겹치지 않고, slug·위키 제목·링크는 같은 이름의 기존 브랜드에서 이어받습니다. 지난주 순위는 API 값 → 바로 지난주 데이터 → 모르면 `미확인` 순서입니다.
- 빌드는 데이터를 먼저 검사합니다: 순위 1..N · slug 영문 · https 링크 · 주파수 충돌이 어긋나면 사이트를 만들지 않고 멈춥니다. 새 브랜드의 og 이미지가 아직 없으면 `og/main.png` 로 대신하고 알려 주며, `npm run og` 후 다시 빌드하면 개별 이미지가 붙습니다.

### 쓴 GenRank.com API 경로 · 외부 출처

| 쓰임 | 경로 / 출처 | 라이선스·비고 |
|---|---|---|
| 주간 카테고리 순위·점수·브랜드 링크 (시드) | `https://www.genrank.com/ko-kr/c/{카테고리}` 10곳 — `places-cafes`(카페) · `places-bathhouses`(사우나) · `places-realestate`(동네) · `activities-social`(사교) · `content-tv-kdramas`(K-드라마) · `content-music-jazz`(재즈) · `animals-plants`(식물) · `products-health-sleep`(수면용품) · `activities-learning`(학습) · `concepts-philosophy`(철학) | 공개 페이지에서 2026-12-29 확인한 2026-53 주 값. 원본 링크는 브랜드별 `https://www.genrank.com/ko-kr/e/{브랜드}`, 카테고리별 `/ko-kr/c/{카테고리}`, 주차 고정 `/ko-kr/w/2026-53/c/{카테고리}` |
| 라이브 동기화 (키 발급 시) | `GET {GENRANK_API_BASE}/categories/{categoryId}/ranking?week=latest&limit=6` (Bearer `GENRANK_API_KEY`) — `scripts/sync-genrank.mjs` | API 한도(공모전 안내): 분 30 · 일 1,000 · 월 10,000건. 응답은 빌드 타임에만 받아 캐시 |
| 실시간 날씨 | `https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.9780&current=temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&timezone=Asia/Seoul` | Open-Meteo 무키 API · CC BY 4.0 · 실패 시 기본 멘트 |
| 배경 한 줄 | `https://ko.wikipedia.org/api/rest_v1/page/summary/{제목}` | 위키백과 한국어 REST API · CC BY-SA 4.0 · 문서가 없거나 실패하면 건너뜀 |
| 환경음 | **Web Audio API 자체 합성** (화이트 노이즈 필터·LFO·오실레이터·클릭) — `src/app.js` Engine | 저작권 음원 0곡 · 외부 오디오 파일 0개 |
| 음성 | 브라우저 내장 `speechSynthesis` (Web Speech API, ko-KR) | 파일 용량 0 · 미지원 브라우저는 자막으로 대체 |
| 글꼴 | Pretendard v1.3.9 (jsDelivr `orioncactus/pretendard`), Hahmlet (Google Fonts) | SIL OFL 1.1 |

> 시드 데이터에는 `source: "genrank-2026-w53-seed"` 를 정직하게 적어 두었습니다. 순위·점수는 GenRank.com 공개 카테고리 페이지에서 확인한 실제 2026-53 주 값이고, API 키가 연결되면 `source: "genrank-api-live"` 로 교체됩니다.

---

## 3. 폭별 확인표 (실제 캡처 + 실측)

`scripts/verify_local.py`(Playwright Chromium)로 1280×800 · 390×844 를 직접 조작해 캡처했고, 4개 폭에서 레이아웃을 실측했습니다.

| 폭 | 가로 넘침 | 밴드 탭 | 다이얼 크기 | 본문 글자 | 첫 화면의 다이얼 시작 y | 콘솔 오류 |
|---|---|---|---|---|---|---|
| 360px | **0px** | 1줄 · 42px | 168px | 15px | 420px | 0 |
| **390px** | **0px** | 1줄 · 42px | 168px | 15px | 420px | 0 |
| 768px | **0px** | 1줄 · 50px | 196px | 15px | 500px | 0 |
| **1280px** | **0px** | 1줄 · 50px | 196px | 15px | 443px | 0 |

- 캡처 파일: `docs/desktop-v01.png` (1280×800) · `docs/mobile-v01.png` (390×844, DPR 2 → 780×1688)
- 390px 첫 화면에 히어로 · `출처: GenRank.com` · `측정 주 2026-53 주` · 밴드 4탭 · 카테고리 필 · 다이얼 · `88.1 MHz 카페 1위 컴포즈커피` · 원본 링크 · 튜닝 스케일이 모두 들어옵니다.
- 터치 목표: 일반 버튼 44px 이상, 모바일 `.btn-small`·카테고리 필 44px, 프리셋 48px.
- 웜 페이퍼 토큰: 바탕 `#F6F1E7` · 카드 `#FFFDF8` · 채움 `#EDE6D8` · 잉크 `#23201B` · 황동 `#B45309` · 주황 `#9A3412`. 그라데이션 0 · 이모지 아이콘 0 · 카드 테두리/그림자 0.

### 실제 동작 검증 결과 (v0.1 기준 · 로컬 127.0.0.1:8137, Playwright)

| 기능 | 검증 결과 |
|---|---|
| 콘솔 오류 / 페이지 오류 / 실패 요청 | 데스크톱 **0 / 0 / 0**, 모바일 **0**, 개별 주파수 페이지 **0** |
| 다이얼 "한 칸 옆 →" | 88.1 컴포즈커피 → **88.3 투썸**, URL `?band=fm-88-92&fm=88.3` 갱신 |
| 밴드 탭 | `FM 93–97 밤의 취향` → **93.1 갯마을 차차차** |
| 카테고리 필 | `재즈` → **94.3 마일스 데이비스** |
| 키보드 ← → | 94.3 → **94.1 시그널**(K-드라마 6위) |
| 프리셋 1·2·3 | 저장 → localStorage `{"1":{"band":"fm-88-92","fm":"88.1","name":"카페 1위 컴포즈커피"}}` → 다른 주파수(88.3)에서 1번 눌러 **88.1 복귀** |
| 공유 링크 복사 | 클립보드 `…/index.html?band=fm-88-92&fm=88.1`, 토스트 표시 |
| `.ics` 모닝 알람 | `genrank-radio-88-1.ics` 다운로드, `BEGIN:VEVENT` · `DTSTART;TZID=Asia/Seoul:…T070000` · `URL` · `VALARM` 포함 |
| 수면 타이머 | 15분 시작 → `수면 타이머 — 14:59 남음` → 끄기 → `수면 타이머를 껐어요.` |
| 소리 켜기 (Web Audio + TTS) | 버튼 `소리 켜기 → 소리 끄기`, 자막 `88.1, AI 여섯 곳이 가장 많이 말한 카페 1위는 컴포즈커피. GenRank 점수 196.2.` → 6초 뒤 날씨 반전 멘트로 전환, TTS 안내 숨김 |
| 실시간 날씨 | `지금 서울 체감 -5.0℃ · 맑음 · 강수 0.0mm · 바람 4.2 m/s` (Open-Meteo 응답) → 반전 멘트 자동 생성 |
| 위키백과 배경 | `컴포즈커피(COMPOSE COFFEE)는 2014년 부산에서 시작한 대한민국의 커피 체인점이다. …` + 원문 링크 |
| 개별 SSG 페이지 직접 열기 | `/s/fm-93-97/94-3-miles-davis/index.html` → 제목 `94.3 MHz · 재즈 1위 마일스 데이비스 — 주파수 한 칸 옆`, 다이얼 **94.3**, canonical·og:image 절대 URL 일치 |
| 내부 링크·에셋 전수 검사 | HTML **76장**, 깨진 링크 **0**, title/description/og:image/canonical/출처·측정 주 누락 **0** |
| 모바일 터치 | 390px에서 `한 칸 옆 →` 탭 → **88.1 → 88.3** |

---

## 4. 만든 페이지 (SSG 개별 URL)

- 메인 `docs/index.html` — 첫 HTML에 히어로·다이얼·반전 멘트·순위표·밴드 4·카테고리 10·전체 편성표 60칸이 모두 들어 있음
- 밴드 4장 `/b/{band}/` — `b/fm-88-92/`, `b/fm-93-97/`, `b/fm-98-102/`, `b/fm-103-107/`
- 카테고리 10장 `/c/{category}/` — `c/cafe/`, `c/sauna/`, `c/dongne/`, `c/sagyo/`, `c/kdrama/`, `c/jazz/`, `c/plants/`, `c/sleep/`, `c/learning/`, `c/philosophy/`
- 주파수(브랜드) 60장 `/s/{band}/{freq}-{slug}/` — 예: `s/fm-88-92/88-1-compose-coffee/`, `s/fm-93-97/94-3-miles-davis/`, `s/fm-103-107/104-3-stoicism/`
- `404.html` · `robots.txt`(Allow, Sitemap) · `sitemap.xml`(75 URL) · `assets/{styles.css,app.js,data.js,favicon.svg}` · `og/*.png` 75장(1200×630)

### 주파수 배치 규칙

- 카테고리 **앵커** 주파수: 밴드 첫 카테고리는 밴드 시작(88.1 · 93.1 · 98.1 · 103.1), 같은 밴드의 다음 카테고리는 **+1.2 MHz**(89.3 · 90.5 · 91.7 / 94.3 / 99.3 / 104.3).
- 같은 카테고리 안에서 **순위 한 칸 = +0.2 MHz** (1위 앵커 → 2위 +0.2 → … 6위 +1.0).
  - 예: `88.1` 카페 1위 컴포즈커피 → `88.3` 2위 투썸 → `88.5` 3위 메가커피 → `88.7` 빽다방 → `88.9` 성심당 → `89.1` 더벤티 → `89.3` 사우나 1위 스플라스 리솜.
  - 4개 밴드 폭(≈4.9 MHz) 안에 카테고리 4·2·2·2개의 6순위를 모두 담으려면 1.2 MHz 간격으로는 5칸까지만 들어가기 때문에, **앵커 사이(1.2 MHz)를 카테고리 경계, 그 안 0.2 MHz를 순위 칸**으로 나눴습니다. 그래서 "한 칸 옆" 버튼은 0.2 MHz씩(같은 카테고리 다음 순위) 움직이고, 카테고리 6위 다음 칸은 다음 카테고리 1위(89.3·90.5·91.7 등)입니다.

---

## 5. v0.2 에서 고친 것

- **방송이 이어지지 않던 문제**: 버튼·키보드·밴드 탭·자동 이동으로 주파수를 바꾸면 소리는 바뀌어도 새 방송 멘트가 나오지 않고, 그래서 30초 자동 이동이 한 번 뒤 멈췄습니다 → 소리가 켜져 있으면 어떤 방법으로 옮겨도 그 주파수 방송이 나옵니다.
- **환경음이 켜지지 않던 문제**: 방송 시작이 환경음 시작 예약까지 지웠습니다 → 환경음 예약을 따로 둡니다.
- **말이 중간에 잘리던 문제**: 첫 문장을 읽는 중에 다음 문장이 시작돼 앞 문장이 끊겼습니다 → 문장 단위로 차례로 읽습니다.
- **보안**: 화면에 넣는 이름·링크·위키 요약·프리셋을 모두 이스케이프하고, 링크는 https 만 허용, 구조화 데이터(JSON-LD)는 `</script>` 를 끊습니다.
- **알람 시간대**: 브라우저가 있는 지역의 7시에 서울 시간대 표시를 붙이던 것을 한국 시간 7시(UTC 표기)로 바꾸고, 긴 줄 접기·쉼표 이스케이프를 넣었습니다.
- **조사**: `컴포즈커피이` 같은 받침 오류를 고쳤습니다.
- **표기**: 실제 범위(88.1–105.3, 60칸)를 보여 주고, sitemap 의 `lastmod` 는 데이터 기준일을 씁니다.
- **CI**: PR 마다 테스트와 "docs/ 가 지금 소스로 빌드한 결과와 같은지" 검사를 돌리고, 배포는 main 에서 테스트가 통과한 뒤에만 합니다.

## 6. 정직하게 남겨 둔 것 · 다음 할 일

- **GenRank API 키 실연동**: 공모전 페이지에는 아직 API 경로·키 발급 화면이 공개되지 않았습니다. 키를 받으면 `scripts/sync-genrank.mjs` 로 `data/genrank-live.json` 을 만들어 빌드하면 됩니다(코드 경로는 준비 완료, 실요청은 미검증).
- **시연 영상(15초)**: 다이얼을 돌려 `치직—` → 88.1 → 날씨 경고 → 89.3(온천 물소리) → `.ics` 저장 → `출처: GenRank.com`, 이 흐름을 그대로 촬영하면 됩니다. 아직 녹화·업로드 전입니다.
- **공모전 제출**: GenRank.com 로그인 + 문자 인증 후 배포 URL + GitHub 커밋 URL + 영상 URL 로 제출(아직 미제출).
- 측정 주가 바뀌면 `data/genrank-seed.json` 을 갱신하거나 `sync-genrank.mjs` 로 라이브로 바꿔 다시 빌드합니다.

- `scripts/make_og.py` 는 Noto CJK 글꼴 경로가 특정 기기 경로로 적혀 있어 다른 기기에서는 경로를 바꿔야 합니다.
- 날씨는 서울 기준입니다.

## 라이선스

- 코드: MIT (`LICENSE`)
- 순위 데이터: GenRank.com (측정 주 2026-53 주, `출처: GenRank.com`)
- 날씨: Open-Meteo (CC BY 4.0) · 배경 설명: 위키백과 (CC BY-SA 4.0) · 글꼴: Pretendard · Hahmlet (SIL OFL 1.1)
