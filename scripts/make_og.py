#!/usr/bin/env python3
"""주파수 한 칸 옆 — 정적 og:image 생성기 (1200×630 PNG, Pillow만 사용)

    python3 scripts/make_og.py

data/genrank-seed.json 을 읽어 docs/og/ 아래에
  main.png · band-{밴드}.png · cat-{카테고리}.png · {freqSlug}-{brandSlug}.png  (총 75장)을 만든다.
"""
import json
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "og"
SEED = json.loads((ROOT / "data" / "genrank-seed.json").read_text(encoding="utf-8"))

SANS = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"
SERIF = "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf"
MONO = "/usr/share/fonts/pickle-hwp/NotoSansMonoCJKkr-Regular.ttf"

GROUND = (246, 241, 231)
CARD = (255, 253, 248)
FILL = (237, 230, 216)
INK = (35, 32, 27)
QUIET = (94, 86, 72)
BRASS = (180, 83, 9)
DEEP = (154, 52, 18)
LINE = (226, 216, 197)

W, H = 1200, 630


def font(path, size):
    return ImageFont.truetype(path, size)


def text_w(draw, text, f):
    box = draw.textbbox((0, 0), text, font=f)
    return box[2] - box[0]


def fit(draw, text, path, size, max_w):
    while size > 22:
        f = font(path, size)
        if text_w(draw, text, f) <= max_w:
            return f
        size -= 4
    return font(path, size)


def base(label_top_right="2026-53 주 · 출처: GenRank.com"):
    img = Image.new("RGB", (W, H), GROUND)
    d = ImageDraw.Draw(img)
    # 종이 위 카드 한 장
    d.rounded_rectangle((48, 48, W - 48, H - 48), radius=28, fill=CARD)
    # 왼쪽 위 라벨
    d.text((88, 86), "주파수 한 칸 옆", font=font(SERIF, 30), fill=INK)
    d.text((88, 128), "AI 1위 대신, 다이얼 한 칸 옆", font=font(SANS, 20), fill=QUIET)
    # 오른쪽 위 측정 주
    f = font(SANS, 20)
    tw = text_w(d, label_top_right, f)
    d.text((W - 88 - tw, 90), label_top_right, font=f, fill=BRASS)
    # 아래 출처
    d.text((88, H - 110), "출처: GenRank.com  ·  측정 주 2026-53 주  ·  AI 서비스 6곳 · 7,051개 질문", font=font(SANS, 20), fill=QUIET)
    return img, d


def draw_dial(d, cx, cy, r, freq):
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=FILL, outline=LINE, width=2)
    for f in range(88, 109):
        ang = -135 + ((f - 88.1) / (108.0 - 88.1)) * 270
        rad = math.radians(ang - 90)
        r1 = r - (18 if f % 4 == 0 else 12)
        r2 = r - 4
        d.line((cx + r1 * math.cos(rad), cy + r1 * math.sin(rad),
                cx + r2 * math.cos(rad), cy + r2 * math.sin(rad)),
               fill=DEEP if f % 4 == 0 else QUIET, width=3 if f % 4 == 0 else 2)
    ang = -135 + ((freq - 88.1) / (108.0 - 88.1)) * 270
    rad = math.radians(ang - 90)
    d.line((cx, cy, cx + (r - 26) * math.cos(rad), cy + (r - 26) * math.sin(rad)), fill=BRASS, width=7)
    d.ellipse((cx - 8, cy - 8, cx + 8, cy + 8), fill=INK)


def wrap(draw, text, f, max_w):
    words = list(text)
    lines, cur = [], ""
    for ch in words:
        if ch == "\n":
            lines.append(cur); cur = ""; continue
        if text_w(draw, cur + ch, f) > max_w:
            lines.append(cur); cur = ch
        else:
            cur += ch
    if cur:
        lines.append(cur)
    return lines[:4]


def station_cards():
    out = []
    cats = {c["id"]: c for c in SEED["categories"]}
    bands = {b["id"]: b for b in SEED["bands"]}
    for band in SEED["bands"]:
        for cid in band["categories"]:
            cat = cats[cid]
            for b in sorted(cat["brands"], key=lambda x: x["rank"]):
                freq = round(cat["anchor"] + (b["rank"] - 1) * 0.2, 1)
                out.append((band, cat, b, freq))
    return out


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    made = 0

    # main
    img, d = base()
    d.text((88, 210), "AI 1위 대신,", font=font(SERIF, 76), fill=INK)
    d.text((88, 306), "다이얼 한 칸 옆.", font=font(SERIF, 76), fill=DEEP)
    d.text((92, 430), "88.1은 AI 1위 — 한 칸 옆 2~6위가 지금 날씨로 말을 걸어요", font=font(SANS, 28), fill=QUIET)
    draw_dial(d, 1010, 320, 118, 88.1)
    img.save(OUT / "main.png", optimize=True); made += 1

    # bands
    for band in SEED["bands"]:
        img, d = base()
        d.text((88, 200), band["label"], font=font(MONO, 54), fill=BRASS)
        f = fit(d, band["name"], SERIF, 92, 760)
        d.text((88, 268), band["name"], font=f, fill=INK)
        cats = " · ".join(c["short"] for c in SEED["categories"] if c["id"] in band["categories"])
        d.text((92, 392), cats, font=font(SANS, 30), fill=QUIET)
        sts = [s for s in station_cards() if s[0]["id"] == band["id"]]
        d.text((92, 440), f"{sts[0][3]:.1f}–{sts[-1][3]:.1f} MHz · {len(sts)}칸", font=font(MONO, 26), fill=DEEP)
        draw_dial(d, 1010, 320, 118, sts[0][3])
        img.save(OUT / f"band-{band['id']}.png", optimize=True); made += 1

    # categories
    for cat in SEED["categories"]:
        img, d = base()
        f = fit(d, cat["name"], SERIF, 68, 780)
        d.text((88, 196), cat["name"], font=f, fill=INK)
        d.text((92, 286), f"앵커 {cat['anchor']:.1f} MHz · 질문 {cat['questionCount']}개 합산 · 브랜드 {cat['brandCount']}개 중 상위 6", font=font(SANS, 24), fill=QUIET)
        y = 344
        for b in sorted(cat["brands"], key=lambda x: x["rank"])[:4]:
            d.text((92, y), f"{b['rank']}위", font=font(MONO, 26), fill=BRASS)
            nm = b["name"]
            f2 = font(SANS, 28)
            while text_w(d, nm, f2) > 560 and nm:
                nm = nm[:-1]
            d.text((180, y), nm, font=f2, fill=INK)
            d.text((92 + 640, y), f"{b['score']:.1f}", font=font(MONO, 26), fill=DEEP)
            y += 42
        draw_dial(d, 1010, 320, 118, cat["anchor"])
        img.save(OUT / f"cat-{cat['id']}.png", optimize=True); made += 1

    # stations (60)
    for band, cat, b, freq in station_cards():
        img, d = base()
        d.text((88, 178), f"{freq:.1f}", font=font(MONO, 96), fill=DEEP)
        d.text((360, 232), "MHz", font=font(MONO, 30), fill=BRASS)
        d.text((470, 206), f"{cat['short']} {b['rank']}위", font=font(SANS, 30), fill=QUIET)
        f = fit(d, b["name"], SERIF, 70, 800)
        d.text((88, 318), b["name"], font=f, fill=INK)
        d.text((92, 420), f"GenRank 점수 {b['score']:.1f} · {band['label']} {band['name']} · {cat['name']}", font=font(SANS, 24), fill=QUIET)
        d.text((92, 458), "AI 1위 대신, 다이얼 한 칸 옆", font=font(SANS, 22), fill=BRASS)
        draw_dial(d, 1010, 320, 118, freq)
        slug = f"{freq:.1f}".replace(".", "-") + "-" + b["slug"]
        img.save(OUT / f"{slug}.png", optimize=True); made += 1

    print(f"og images: {made}")


if __name__ == "__main__":
    main()
