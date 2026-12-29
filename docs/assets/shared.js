/*!
 * 주파수 한 칸 옆 — shared.js
 * 브라우저(app.js)와 빌드(scripts/build.mjs)·테스트(tests/)가 함께 쓰는 순수 함수 모음.
 * DOM·네트워크에 손대지 않는다. 브라우저에서는 window.GRShared, Node에서는 vm 컨텍스트의 window.GRShared.
 */
(function (root) {
  'use strict';

  /* ── 안전한 출력 ───────────────────────────────────────────── */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  // 외부로 나가는 링크는 https:// 만 허용한다. javascript:·data: 등은 '#'으로 막는다.
  function safeUrl(u) {
    var s = String(u == null ? '' : u).trim();
    return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : '#';
  }
  // <script> 안에 넣는 JSON. </script>·<!-- 와 줄 구분자(U+2028/2029)를 끊는다.
  function jsonForScript(obj) {
    return JSON.stringify(obj)
      .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  }

  /* ── 한국 시간(KST, UTC+9, 서머타임 없음) ─────────────────── */
  var KST_MS = 9 * 3600 * 1000;
  function kstParts(date) {
    var k = new Date(date.getTime() + KST_MS);
    return { y: k.getUTCFullYear(), m: k.getUTCMonth(), d: k.getUTCDate(), h: k.getUTCHours(), min: k.getUTCMinutes() };
  }
  // now 이후 가장 가까운 한국 시간 hh:00 (UTC Date 반환)
  function nextKstTime(now, hour) {
    var p = kstParts(now);
    var t = new Date(Date.UTC(p.y, p.m, p.d, hour, 0, 0) - KST_MS);
    if (t.getTime() <= now.getTime()) t = new Date(t.getTime() + 24 * 3600 * 1000);
    return t;
  }
  function timeOfDay(hour) {
    if (hour < 5) return { key: 'dawn', word: '새벽' };
    if (hour < 11) return { key: 'morning', word: '아침' };
    if (hour < 14) return { key: 'noon', word: '점심' };
    if (hour < 18) return { key: 'afternoon', word: '오후' };
    if (hour < 22) return { key: 'evening', word: '저녁' };
    return { key: 'night', word: '밤' };
  }
  function hourText(hour) {
    var h12 = hour % 12 === 0 ? 12 : hour % 12;
    return timeOfDay(hour).word + ' ' + h12 + '시';
  }

  /* ── .ics (RFC 5545) ───────────────────────────────────────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function icsUtc(d) {
    return d.getUTCFullYear() + pad2(d.getUTCMonth() + 1) + pad2(d.getUTCDate()) + 'T' +
      pad2(d.getUTCHours()) + pad2(d.getUTCMinutes()) + pad2(d.getUTCSeconds()) + 'Z';
  }
  function icsText(s) {
    return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }
  // 한 줄 75옥텟 제한: UTF-8 바이트 기준으로 접되 글자 중간은 자르지 않는다.
  function icsFold(line) {
    var out = [], cur = '', bytes = 0, limit = 75;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      var code = line.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff && i + 1 < line.length) { ch += line[i + 1]; i++; }
      var b = utf8Len(ch);
      if (bytes + b > limit) { out.push(cur); cur = ' '; bytes = 1; limit = 75; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n');
  }
  function utf8Len(ch) {
    var c = ch.codePointAt(0);
    return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  /**
   * 내일(또는 오늘) 한국 시간 아침 7시 알람. 시간은 UTC(Z)로 적어 어느 나라 캘린더에서도 같은 순간을 가리킨다.
   * opts: { st, week, link, now, hour }
   */
  function buildIcs(opts) {
    var st = opts.st, now = opts.now || new Date(), hour = opts.hour == null ? 7 : opts.hour;
    var start = nextKstTime(now, hour);
    var end = new Date(start.getTime() + 10 * 60000);
    var kp = kstParts(start);
    var summary = '주파수 한 칸 옆 — ' + st.freqText + ' MHz ' + st.categoryShort + ' ' + st.rank + '위 ' + st.name;
    var desc = [
      'AI 1위 대신 주파수 한 칸 옆.',
      '한국 시간 아침 ' + hour + '시 알람',
      '출처: GenRank.com (' + opts.week + ' 주)',
      st.categoryName + ' ' + st.rank + '위 · GenRank 점수 ' + fmt1(st.score),
      safeUrl(st.url),
      opts.link
    ].join('\n');
    var lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//genrank-radio//frequency-one-notch//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      'UID:genrank-radio-' + st.freqSlug + '-' + kp.y + pad2(kp.m + 1) + pad2(kp.d) + '@daegu-agent-crew.github.io',
      'DTSTAMP:' + icsUtc(now),
      'DTSTART:' + icsUtc(start),
      'DTEND:' + icsUtc(end),
      'SUMMARY:' + icsText(summary),
      'DESCRIPTION:' + icsText(desc),
      'URL:' + opts.link,
      'BEGIN:VALARM', 'TRIGGER:-PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(summary), 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'
    ];
    return lines.map(icsFold).join('\r\n') + '\r\n';
  }

  /* ── 조사(받침에 따라 이/가, 은/는, 와/과, 을/를) ─────────── */
  function hasBatchim(word) {
    var w = String(word).replace(/[\s)\]」』'"]+$/, '');
    var c = w.charCodeAt(w.length - 1);
    if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 !== 0;
    if (/[0-9]$/.test(w)) return /[013678]$/.test(w);          // 영·일·삼·육·칠·팔
    if (/[a-z]$/i.test(w)) return /[lmnr]$/i.test(w);
    return false;
  }
  function josa(word, withB, withoutB) { return String(word) + (hasBatchim(word) ? withB : withoutB); }

  /* ── 숫자·순위 이야기 ─────────────────────────────────────── */
  function fmt1(n) { return (Math.round(Number(n) * 10) / 10).toFixed(1); }
  var KO_COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
  function steps(n) { return (KO_COUNT[n] || String(n)) + ' 계단'; }
  // 같은 카테고리 안의 앞뒤 순위와 점수 차, 지난주 대비 움직임
  function stationFacts(st, sameCat) {
    var sorted = sameCat.slice().sort(function (a, b) { return a.rank - b.rank; });
    var above = null, below = null, top = sorted[0];
    for (var i = 0; i < sorted.length; i++) {
      if (sorted[i].rank === st.rank) { above = sorted[i - 1] || null; below = sorted[i + 1] || null; }
    }
    var move = null;
    if (st.prevRank == null) move = { kind: 'unknown' };
    else if (st.prevRank === st.rank) move = { kind: 'same' };
    else if (st.prevRank > st.rank) move = { kind: 'up', n: st.prevRank - st.rank };
    else move = { kind: 'down', n: st.rank - st.prevRank };
    return {
      top: top, above: above, below: below, move: move,
      gapAbove: above ? Math.round((above.score - st.score) * 10) / 10 : null,
      gapBelow: below ? Math.round((st.score - below.score) * 10) / 10 : null,
      gapTop: top && top !== st ? Math.round((top.score - st.score) * 10) / 10 : null
    };
  }
  function moveText(move) {
    if (!move || move.kind === 'unknown') return '';
    if (move.kind === 'same') return '지난주와 같은 자리';
    if (move.kind === 'up') return '지난주보다 ' + steps(move.n) + ' 올라옴';
    return '지난주보다 ' + steps(move.n) + ' 내려감';
  }
  // 정적 페이지와 방송에 같이 쓰는 "이번 주 한 줄"
  function weekLine(st, sameCat) {
    var f = stationFacts(st, sameCat);
    var parts = [];
    if (st.rank === 1) {
      parts.push(st.categoryShort + ' 1위');
      if (f.below) parts.push('2위 ' + f.below.name + '보다 ' + fmt1(f.gapBelow) + '점 앞섬');
    } else {
      parts.push(st.categoryShort + ' ' + st.rank + '위');
      if (f.above) parts.push(f.above.rank + '위 ' + josa(f.above.name, '과', '와') + ' ' + fmt1(f.gapAbove) + '점 차');
      if (f.gapTop != null && f.above && f.above.rank !== 1) parts.push('1위와는 ' + fmt1(f.gapTop) + '점 차');
    }
    var m = moveText(f.move);
    if (m) parts.push(m);
    return parts.join(' · ');
  }

  /* ── 소리 내어 읽기 좋게 고친 문장 ─────────────────────────── */
  // 자막은 그대로 두고, TTS에 넘길 문장만 고친다.
  function sayify(text) {
    return String(text)
      .replace(/GenRank\.com/g, '젠랭크 닷컴')
      .replace(/GenRank/g, '젠랭크')
      .replace(/Open-Meteo/g, '오픈 메테오')
      .replace(/(\d+(?:\.\d)?)\s*MHz/g, '$1 메가헤르츠')
      .replace(/-(\d+(?:\.\d)?)℃/g, '영하 $1℃')
      .replace(/(\d+)\.0(?=℃|도|점|mm|\s?m\/s)/g, '$1')
      .replace(/℃/g, '도')
      .replace(/(\d)\s*mm/g, '$1 밀리미터')
      .replace(/(\d)\s*m\/s/g, '$1 미터')
      .replace(/\bAI\b/g, '에이아이')
      .replace(/[「」『』«»]/g, '')
      .replace(/\s*[—–]\s*/g, ', ')
      .replace(/\s*·\s*/g, ', ')
      .replace(/치직,?\s*/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  // 문장 단위로 끊는다(긴 발화가 중간에 끊기는 크롬 TTS 버그를 피하고 쉼을 만든다).
  function splitSentences(text) {
    var out = [], cur = '', t = String(text);
    for (var i = 0; i < t.length; i++) {
      cur += t[i];
      if (/[.!?。]/.test(t[i]) && (i + 1 >= t.length || /\s/.test(t[i + 1]))) {
        if (cur.trim()) out.push(cur.trim());
        cur = '';
      }
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  // 한국어 음성 고르기: 자연스러운 목소리를 앞에 둔다.
  function rankVoice(v) {
    if (!v || !/^ko/i.test(v.lang || '')) return -1;
    var n = (v.name || '') + ' ' + (v.voiceURI || '');
    var s = 10;
    if (/natural|neural|online/i.test(n)) s += 50;          // Edge/Windows 자연 음성 (SunHi·InJoon Online (Natural))
    if (/premium|enhanced|향상/i.test(n)) s += 40;           // Apple 고품질 음성
    if (/google/i.test(n)) s += 30;                          // 크롬 Google 한국의
    if (/yuna|유나|sora|sunhi|선히|injoon|인준|heami|hyunsu/i.test(n)) s += 10;
    if (v.localService === false) s += 5;
    if (/compact|eloquence|novelty/i.test(n)) s -= 30;
    return s;
  }
  function pickKoVoice(voices) {
    var best = null, bs = -1;
    (voices || []).forEach(function (v) { var s = rankVoice(v); if (s > bs) { bs = s; best = v; } });
    return bs >= 0 ? best : null;
  }
  // 자막만 보여 줄 때·TTS가 끝 신호를 안 줄 때 쓰는 읽기 시간 추정 (ms)
  function estimateMs(text, rate) {
    var chars = String(text).replace(/\s/g, '').length;
    return Math.max(1800, Math.round((chars * 135) / (rate || 1)) + 400);
  }

  root.GRShared = {
    esc: esc, safeUrl: safeUrl, jsonForScript: jsonForScript,
    kstParts: kstParts, nextKstTime: nextKstTime, timeOfDay: timeOfDay, hourText: hourText,
    buildIcs: buildIcs, hasBatchim: hasBatchim, josa: josa, icsFold: icsFold, icsText: icsText,
    fmt1: fmt1, stationFacts: stationFacts, moveText: moveText, weekLine: weekLine, steps: steps,
    sayify: sayify, splitSentences: splitSentences, rankVoice: rankVoice, pickKoVoice: pickKoVoice, estimateMs: estimateMs
  };
})(typeof window !== 'undefined' ? window : this);
