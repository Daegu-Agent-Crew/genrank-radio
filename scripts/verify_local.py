#!/usr/bin/env python3
"""주파수 한 칸 옆 — 로컬 정적 서버 검증 + 실제 화면 캡처 (Playwright, Chromium)

    python3 scripts/verify_local.py [http://127.0.0.1:8137]

하는 일
  1) 데스크톱 1280×800 · 모바일 390×844 에뮬레이션으로 메인 화면을 열어 콘솔 오류·실패 요청을 센다.
  2) 다이얼 전환(한 칸 옆 버튼 · 밴드 탭 · 카테고리 필 · 키보드), 프리셋 저장(localStorage), 공유 링크, .ics 다운로드,
     소리 켜기(Web Audio), 방송 자막 전환, 날씨(Open-Meteo) 줄을 실제로 조작해 확인한다.
  3) docs/desktop-v01.png · docs/mobile-v01.png 를 저장한다.
  4) docs/ 전체 HTML 의 내부 링크·에셋 경로가 실제 파일로 존재하는지, 모든 페이지에 title/description/og:image/canonical/출처 표기가 있는지 검사한다.
"""
import json
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8137"
REPORT = ROOT / "scripts" / ".verify-local.json"


def link_check():
    missing = []
    pages = sorted(DOCS.rglob("*.html"))
    bad_meta = []
    for p in pages:
        html = p.read_text(encoding="utf-8")
        rel = p.relative_to(DOCS).as_posix()
        if "<title>" not in html or 'name="description"' not in html or 'property="og:image"' not in html or 'rel="canonical"' not in html:
            bad_meta.append(rel)
        if "출처: " not in html or "GenRank.com" not in html or "2026-53 주" not in html:
            bad_meta.append(rel + " (source/week)")
        for m in re.finditer(r'(?:href|src)="([^"]+)"', html):
            u = m.group(1)
            if u.startswith(("http://", "https://", "mailto:", "data:", "#", "javascript:")):
                continue
            path_part = unquote(urlparse(u).path)
            if path_part in ("", "./"):
                continue
            target = (p.parent / path_part).resolve()
            if target.is_dir():
                target = target / "index.html"
            if not target.exists():
                missing.append(f"{rel} -> {u}")
    return {"pages": len(pages), "badMeta": bad_meta, "missingLinks": missing}


def main():
    res = {"base": BASE, "consoleErrors": [], "pageErrors": [], "failedRequests": [], "checks": {}}
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        # ── 데스크톱 ───────────────────────────────────────────────
        ctx = browser.new_context(viewport={"width": 1280, "height": 800}, locale="ko-KR",
                                  permissions=["clipboard-read", "clipboard-write"])
        page = ctx.new_page()
        page.on("console", lambda m: res["consoleErrors"].append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: res["pageErrors"].append(str(e)))
        page.on("requestfailed", lambda r: res["failedRequests"].append(f"{r.url} :: {r.failure}"))

        page.goto(BASE + "/index.html", wait_until="networkidle")
        page.wait_for_timeout(1200)
        res["checks"]["desktopTitle"] = page.title()
        res["checks"]["freqInitial"] = page.inner_text("#freqBig")
        res["checks"]["stationInitial"] = page.inner_text("#stationName")
        res["checks"]["weatherLine"] = page.inner_text("#weatherLine")
        res["checks"]["reversal"] = page.inner_text("#reversalLine")
        res["checks"]["wikiLine"] = page.inner_text("#wikiLine")

        # 한 칸 옆 버튼 → 88.3
        page.click("#tuneNextBtn")
        page.wait_for_timeout(400)
        res["checks"]["afterNextFreq"] = page.inner_text("#freqBig")
        res["checks"]["afterNextStation"] = page.inner_text("#stationName")
        res["checks"]["urlAfterNext"] = page.url

        # 밴드 탭: 밤의 취향 → 93.1
        page.click('.band-tab[data-band="fm-93-97"]')
        page.wait_for_timeout(400)
        res["checks"]["afterBandFreq"] = page.inner_text("#freqBig")
        res["checks"]["afterBandName"] = page.inner_text("#stationName")

        # 카테고리 필: 재즈 → 94.3
        page.click('.cat-pill[data-cat="jazz"]')
        page.wait_for_timeout(400)
        res["checks"]["afterCatFreq"] = page.inner_text("#freqBig")
        res["checks"]["afterCatName"] = page.inner_text("#stationName")

        # 키보드 ← → (재즈 1위 94.3 → 왼쪽 94.1 = K-드라마 6위 시그널)
        page.keyboard.press("ArrowLeft")
        page.wait_for_timeout(300)
        res["checks"]["afterKeyLeft"] = page.inner_text("#freqBig") + " " + page.inner_text("#stationName")
        page.keyboard.press("ArrowRight")
        page.wait_for_timeout(300)

        # 홈 밴드로 복귀
        page.click('.band-tab[data-band="fm-88-92"]')
        page.wait_for_timeout(300)
        res["checks"]["backHome"] = page.inner_text("#freqBig") + " " + page.inner_text("#stationName")

        # 프리셋 저장: 저장 모드 → 1번
        page.click("#presetSave")
        page.click('[data-preset="1"]')
        page.wait_for_timeout(200)
        res["checks"]["presetLocalStorage"] = page.evaluate("localStorage.getItem('genrank-radio:presets:v1')")
        res["checks"]["presetLabel"] = page.inner_text('[data-preset="1"]').replace("\n", " ")

        # 다른 주파수로 이동 후 프리셋 1번 눌러 복귀
        page.click("#nextBtn")
        page.wait_for_timeout(200)
        before = page.inner_text("#freqBig")
        page.click('[data-preset="1"]')
        page.wait_for_timeout(300)
        res["checks"]["presetRestore"] = f"{before} -> {page.inner_text('#freqBig')}"

        # 공유 링크 복사
        page.click("#shareBtn")
        page.wait_for_timeout(400)
        res["checks"]["shareToast"] = page.inner_text("#shareToast")
        try:
            res["checks"]["clipboard"] = page.evaluate("navigator.clipboard.readText()")
        except Exception as e:  # noqa
            res["checks"]["clipboard"] = f"(error) {e}"

        # .ics 다운로드
        with page.expect_download() as dl_info:
            page.click("#icsBtn")
        dl = dl_info.value
        ics_path = ROOT / "scripts" / ".test-download.ics"
        dl.save_as(str(ics_path))
        ics_text = ics_path.read_text(encoding="utf-8")
        res["checks"]["icsName"] = dl.suggested_filename
        res["checks"]["icsHasEvent"] = ("BEGIN:VEVENT" in ics_text and "DTSTART;TZID=Asia/Seoul" in ics_text and "주파수 한 칸 옆" in ics_text)

        # 수면 타이머 15분 → 상태 표시 → 끄기
        page.click("#sleep15")
        page.wait_for_timeout(1100)
        res["checks"]["sleepStatus"] = page.inner_text("#sleepStatus")
        page.click("#sleepCancel")
        page.wait_for_timeout(200)
        res["checks"]["sleepCancel"] = page.inner_text("#sleepStatus")

        # 소리 켜기 (Web Audio + TTS)
        page.click("#soundToggle")
        page.wait_for_timeout(2600)
        res["checks"]["soundBtnAfter"] = page.inner_text("#soundToggle")
        res["checks"]["captionAfterSound"] = page.inner_text("#bcCaption")
        page.wait_for_timeout(3800)
        res["checks"]["captionAt6s"] = page.inner_text("#bcCaption")
        page.wait_for_timeout(300)
        res["checks"]["ttsNoteClass"] = page.get_attribute("#ttsNote", "class")

        # 문서 제목·스크린샷 (데스크톱) — 88.1 상태로 되돌려 캡처
        page.click('.band-tab[data-band="fm-88-92"]')
        page.wait_for_timeout(700)
        res["checks"]["finalFreq"] = page.inner_text("#freqBig")
        page.screenshot(path=str(DOCS / "desktop-v01.png"), full_page=False)
        ctx.close()

        # ── 모바일 390×844 ──────────────────────────────────────────
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                   is_mobile=True, has_touch=True, locale="ko-KR")
        mp = mctx.new_page()
        m_errors = []
        mp.on("console", lambda m: m_errors.append(m.text) if m.type == "error" else None)
        mp.on("pageerror", lambda e: m_errors.append(str(e)))
        mp.goto(BASE + "/index.html", wait_until="networkidle")
        mp.wait_for_timeout(1200)
        res["checks"]["mobileOverflowX"] = mp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        res["checks"]["mobileFreq"] = mp.inner_text("#freqBig")
        res["checks"]["mobileHeroSize"] = mp.evaluate("getComputedStyle(document.querySelector('.hero h1')).fontSize")
        res["checks"]["mobileDialTop"] = mp.evaluate("document.querySelector('.card .dial-wrap').getBoundingClientRect().top + window.scrollY")
        res["checks"]["mobileBandTabsH"] = mp.evaluate("document.querySelector('.band-tab').getBoundingClientRect().height")
        mp.screenshot(path=str(DOCS / "mobile-v01.png"), full_page=False)
        res["mobileErrors"] = m_errors

        # 모바일 터치: 한 칸 옆 버튼
        mp.tap("#tuneNextBtn")
        mp.wait_for_timeout(300)
        res["checks"]["mobileAfterNext"] = mp.inner_text("#freqBig")

        # ── 개별 SSG 페이지 직접 열기 ─────────────────────────────
        sp = mctx.new_page()
        sp_errors = []
        sp.on("console", lambda m: sp_errors.append(m.text) if m.type == "error" else None)
        sp.on("pageerror", lambda e: sp_errors.append(str(e)))
        sp.set_viewport_size({"width": 1280, "height": 800})
        sp.goto(BASE + "/s/fm-93-97/94-3-miles-davis/index.html", wait_until="networkidle")
        sp.wait_for_timeout(800)
        res["checks"]["stationPageTitle"] = sp.title()
        res["checks"]["stationPageFreq"] = sp.inner_text("#freqBig") + " " + sp.inner_text("#stationName")
        res["checks"]["stationPageCanonical"] = sp.evaluate("document.querySelector('link[rel=canonical]').href")
        res["checks"]["stationPageOg"] = sp.evaluate("document.querySelector('meta[property=\"og:image\"]').content")
        res["stationPageErrors"] = sp_errors
        mctx.close()
        browser.close()

    res["links"] = link_check()
    REPORT.write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(res, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
