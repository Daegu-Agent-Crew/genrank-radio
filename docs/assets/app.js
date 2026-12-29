/*!
 * 주파수 한 칸 옆 — app.js
 * 아날로그 FM 다이얼 · Web Audio 절차적 환경음(저작권 0%) · Web Speech TTS
 * Open-Meteo 실시간 날씨 · 위키백과 배경 한 줄 · 프리셋/수면 타이머/.ics/공유
 * 의존성 없음. 데이터는 assets/data.js의 window.GENRANK_DATA.
 */
(function () {
  'use strict';

  var DATA = window.GENRANK_DATA;
  var S = window.GRShared;
  if (!DATA || !DATA.stations || !S) return;
  var esc = S.esc, safeUrl = S.safeUrl, josa = S.josa;

  var BASE = window.GENRANK_BASE || '';
  var stations = DATA.stations;
  var bandById = {};
  DATA.bands.forEach(function (b) { bandById[b.id] = b; });
  var catById = {};
  DATA.categories.forEach(function (c) { catById[c.id] = c; });
  var idxByFreq = {};
  stations.forEach(function (s, i) { idxByFreq[s.freqText] = i; });

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    idx: 0,
    soundOn: false,
    volume: 0.7,
    autoMode: 'auto30',      // 'auto30' | 'continuous'
    saveMode: false,
    presets: {},
    weather: null,
    weatherFailed: false,
    sleepUntil: 0,
    broadcastStart: 0,
    broadcastDur: 15000,
    timers: [],
    rafId: 0,
    wikiSeq: 0,
    bcToken: 0,
    voiceName: '',
    rate: 1
  };

  /* ────────────────────────── 유틸 ────────────────────────── */
  function fmt1(n) { return (Math.round(n * 10) / 10).toFixed(1); }
  function clearTimers() {
    state.bcToken += 1;   // 진행 중인 방송·발화 콜백을 무효로
    state.timers.forEach(function (t) { clearTimeout(t); });
    state.timers = [];
    if (state.rafId) { cancelAnimationFrame(state.rafId); state.rafId = 0; }
  }
  function later(fn, ms) { state.timers.push(setTimeout(fn, ms)); }
  // 환경음 시작은 방송 타이머와 따로 둔다(방송을 새로 시작할 때 clearTimers 가 환경음 시작까지 지우지 않게).
  var ambientTimer = 0;
  function ambientSoon(kind, fadeOut, fadeIn, ms) {
    clearTimeout(ambientTimer);
    ambientTimer = setTimeout(function () { if (state.soundOn) engine.startAmbient(kind, fadeOut, fadeIn); }, ms);
  }
  function stationUrl(s) { return BASE + s.page; }
  function shareUrl(s) {
    return location.origin + location.pathname + '?band=' + encodeURIComponent(s.bandId) + '&fm=' + encodeURIComponent(s.freqText);
  }

  /* ────────────────────────── 웹 오디오 엔진 ────────────────────────── */
  function Engine() {
    this.ctx = null;
    this.master = null;
    this.ambient = null;
    this.volume = 0.7;
    this.supported = !!(window.AudioContext || window.webkitAudioContext);
  }
  Engine.prototype.ensure = function () {
    if (!this.supported) return false;
    if (this.ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume * 0.9;
    this.master.connect(this.ctx.destination);
    // 환경음 전용 버스: 말할 때 살짝 줄인다(덕킹)
    this.duckNode = this.ctx.createGain();
    this.duckNode.gain.value = 1;
    this.duckNode.connect(this.master);
    var sr = this.ctx.sampleRate;
    var len = Math.floor(sr * 2);
    var buf = this.ctx.createBuffer(1, len, sr);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    return true;
  };
  Engine.prototype.resume = function () {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  };
  Engine.prototype.setVolume = function (v) {
    this.volume = v;
    if (this.master && this.ctx) {
      var cur = this.master.gain.value < 0.001 ? 0.0001 : this.master.gain.value;
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setValueAtTime(cur, this.ctx.currentTime);
      this.master.gain.linearRampToValueAtTime(Math.max(0.0001, v * 0.9), this.ctx.currentTime + 0.08);
    }
  };
  Engine.prototype.noiseSource = function (loop) {
    var src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = loop !== false;
    return src;
  };
  Engine.prototype.burst = function () {
    if (!this.ensure()) return;
    this.resume();
    var ctx = this.ctx, t = ctx.currentTime;
    var src = this.noiseSource(false), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    bp.type = 'bandpass'; bp.frequency.setValueAtTime(700, t);
    bp.frequency.exponentialRampToValueAtTime(2400, t + 0.34); bp.Q.value = 3.5;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + 0.4);
  };
  Engine.prototype.ping = function () {
    if (!this.ensure()) return;
    var ctx = this.ctx, t = ctx.currentTime;
    var freqs = [1568, 2093];
    for (var i = 0; i < freqs.length; i++) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = freqs[i];
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(i === 0 ? 0.14 : 0.07, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.35);
    }
  };
  Engine.prototype.stopAmbient = function (fade) {
    var a = this.ambient;
    if (!a) return;
    this.ambient = null;
    var ctx = this.ctx, t = ctx.currentTime;
    try {
      a.gain.gain.cancelScheduledValues(t);
      a.gain.gain.setValueAtTime(Math.max(0.0001, a.gain.gain.value), t);
      a.gain.gain.linearRampToValueAtTime(0.0001, t + (fade || 0.6));
    } catch (e) {}
    a.intervals.forEach(clearInterval);
    setTimeout(function () {
      try { a.nodes.forEach(function (n) { n.stop && n.stop(); n.disconnect(); }); } catch (e) {}
    }, ((fade || 0.6) + 0.15) * 1000);
  };
  Engine.prototype.startAmbient = function (kind, fadeOut, fadeIn) {
    if (!this.ensure()) return;
    this.resume();
    this.stopAmbient(fadeOut == null ? 0.5 : fadeOut);
    var ctx = this.ctx, t = ctx.currentTime;
    var amb = { gain: ctx.createGain(), nodes: [], intervals: [] };
    amb.gain.gain.setValueAtTime(0.0001, t);
    amb.gain.gain.linearRampToValueAtTime(1, t + (fadeIn == null ? 0.9 : fadeIn));
    amb.gain.connect(this.duckNode || this.master);
    var self = this;

    function noiseLayer(type, freq, q, level, lfoRate, lfoDepth) {
      var src = self.noiseSource(true), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = type; f.frequency.value = freq; if (q) f.Q.value = q;
      g.gain.value = level;
      src.connect(f); f.connect(g); g.connect(amb.gain);
      src.start(t);
      amb.nodes.push(src);
      if (lfoRate) {
        var l = ctx.createOscillator(), lg = ctx.createGain();
        l.frequency.value = lfoRate; lg.gain.value = lfoDepth || level * 0.5;
        l.connect(lg); lg.connect(g.gain); l.start(t);
        amb.nodes.push(l);
      }
    }
    function tone(freq, type, level, detune) {
      var o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = type || 'sine'; o.frequency.value = freq; if (detune) o.detune.value = detune;
      f.type = 'lowpass'; f.frequency.value = 900;
      g.gain.value = level;
      o.connect(f); f.connect(g); g.connect(amb.gain);
      o.start(t);
      amb.nodes.push(o);
      return g;
    }
    function blip(freq, dur, level, type) {
      var o = ctx.createOscillator(), g = ctx.createGain(), now = ctx.currentTime;
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(level, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.connect(g); g.connect(amb.gain);
      o.start(now); o.stop(now + dur + 0.05);
    }
    function click(level) {
      var src = self.noiseSource(false), f = ctx.createBiquadFilter(), g = ctx.createGain(), now = ctx.currentTime;
      f.type = 'highpass'; f.frequency.value = 1800;
      g.gain.setValueAtTime(level, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
      src.connect(f); f.connect(g); g.connect(amb.gain);
      src.start(now); src.stop(now + 0.05);
    }

    switch (kind) {
      case 'cafe': // 카페 웅성거림 + 찻잔
        noiseLayer('lowpass', 620, 0.6, 0.16, 0.13, 0.06);
        noiseLayer('bandpass', 1100, 1.2, 0.035, 0.21, 0.02);
        amb.intervals.push(setInterval(function () { blip(2100 + Math.random() * 1400, 0.14, 0.028); }, 2600));
        break;
      case 'water': // 빗소리·온천 물소리
        noiseLayer('bandpass', 950, 0.5, 0.15, 0.08, 0.05);
        noiseLayer('highpass', 3200, 0.7, 0.045, 0.17, 0.02);
        amb.intervals.push(setInterval(function () {
          var o = ctx.createOscillator(), g = ctx.createGain(), now = ctx.currentTime;
          o.frequency.setValueAtTime(360 + Math.random() * 200, now);
          o.frequency.exponentialRampToValueAtTime(760 + Math.random() * 300, now + 0.09);
          g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.05, now + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
          o.connect(g); g.connect(amb.gain); o.start(now); o.stop(now + 0.15);
        }, 650));
        break;
      case 'street': // 동네 골목 — 바람 + 발소리
        noiseLayer('lowpass', 420, 0.5, 0.16, 0.07, 0.05);
        amb.intervals.push(setInterval(function () { click(0.05); }, 950));
        break;
      case 'room': // 사교 활동 — 실내 웅성거림
        noiseLayer('bandpass', 520, 0.8, 0.14, 0.16, 0.05);
        noiseLayer('lowpass', 280, 0.5, 0.09, 0.05, 0.03);
        break;
      case 'vinyl': // K-드라마 — LP 지직 + 잔잔한 패드
        noiseLayer('lowpass', 1500, 0.4, 0.02);
        tone(220, 'sine', 0.022); tone(330, 'sine', 0.014);
        amb.intervals.push(setInterval(function () { if (Math.random() < 0.5) click(0.03); }, 110));
        break;
      case 'jazz': // 재즈 — LP 지직 + 웜 로파이 화음
        noiseLayer('lowpass', 1200, 0.4, 0.02);
        tone(130.81, 'triangle', 0.028); tone(164.81, 'triangle', 0.022);
        tone(196.0, 'triangle', 0.022); tone(246.94, 'sine', 0.014);
        amb.intervals.push(setInterval(function () { if (Math.random() < 0.6) click(0.045); }, 95));
        break;
      case 'leaves': // 식물 — 바람 + 나뭇잎
        noiseLayer('bandpass', 1250, 0.45, 0.12, 0.09, 0.055);
        noiseLayer('lowpass', 420, 0.5, 0.07, 0.05, 0.03);
        break;
      case 'sleep': // 수면용품 — 낮은 백색소음 + 느린 호흡
        noiseLayer('lowpass', 300, 0.5, 0.22, 0.05, 0.09);
        tone(98, 'sine', 0.012);
        break;
      case 'clock': // 학습 — 시계 초침 + 종이 넘김
        noiseLayer('lowpass', 480, 0.5, 0.07, 0.05, 0.025);
        amb.intervals.push(setInterval(function () { blip(2400, 0.035, 0.05, 'square'); }, 1000));
        break;
      case 'library': // 철학 — 조용한 서재 + 먼 종소리
        noiseLayer('lowpass', 360, 0.5, 0.08, 0.04, 0.025);
        amb.intervals.push(setInterval(function () { blip(880, 1.1, 0.02); }, 12000));
        break;
      default:
        noiseLayer('lowpass', 500, 0.5, 0.1, 0.1, 0.04);
    }
    this.ambient = amb;
  };
  Engine.prototype.duck = function (on) {
    if (!this.ctx || !this.duckNode) return;
    var g = this.duckNode.gain, t = this.ctx.currentTime;
    try {
      g.cancelScheduledValues(t);
      g.setValueAtTime(Math.max(0.0001, g.value), t);
      g.linearRampToValueAtTime(on ? 0.38 : 1, t + (on ? 0.25 : 0.6));
    } catch (e) {}
  };
  Engine.prototype.fadeOutAll = function (sec) {
    if (!this.ctx || !this.master) return;
    var t = this.ctx.currentTime;
    this.stopAmbient(sec);
    try {
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), t);
      this.master.gain.linearRampToValueAtTime(0.0001, t + sec);
    } catch (e) {}
  };
  var engine = new Engine();

  /* ────────────────────────── 날씨 (Open-Meteo, 무키) ────────────────────────── */
  var WMO = {
    0: '맑음', 1: '대체로 맑음', 2: '구름 조금', 3: '흐림', 45: '안개', 48: '짙은 안개',
    51: '이슬비', 53: '이슬비', 55: '이슬비', 56: '어는 이슬비', 57: '어는 이슬비',
    61: '약한 비', 63: '비', 65: '강한 비', 66: '어는 비', 67: '어는 비',
    71: '약한 눈', 73: '눈', 75: '강한 눈', 77: '눈발', 80: '소나기', 81: '소나기', 82: '강한 소나기',
    85: '눈 소나기', 86: '눈 소나기', 95: '천둥번개', 96: '천둥번개·우박', 99: '천둥번개·우박'
  };
  function wmoText(c) { return WMO[c] || '날씨 정보'; }
  function isBadWeather(w) {
    if (!w) return false;
    var rainy = (w.precip || 0) > 0.05 || (w.code >= 51 && w.code <= 99);
    var t = w.apparent != null ? w.apparent : w.temp;
    return rainy || t <= 4 || t >= 28;
  }
  function weatherSentence(w) {
    var t = fmt1(w.apparent != null ? w.apparent : w.temp);
    return '서울 체감 ' + t + '℃ · ' + wmoText(w.code);
  }
  function loadWeather() {
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.9780' +
      '&current=temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&timezone=Asia%2FSeoul';
    fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    }).then(function (j) {
      var c = j && j.current;
      if (!c) throw new Error('empty');
      state.weather = {
        temp: c.temperature_2m, apparent: c.apparent_temperature,
        precip: c.precipitation, code: c.weather_code, wind: c.wind_speed_10m
      };
      renderWeather();
      renderStationDetail(stations[state.idx], true);
    }).catch(function () {
      state.weatherFailed = true;
      renderWeather();
    });
  }
  function renderWeather() {
    var main = $('weatherLine'), sub = $('weatherSub');
    if (!main) return;
    var w = state.weather;
    if (w) {
      var t = fmt1(w.apparent != null ? w.apparent : w.temp);
      main.innerHTML = '지금 서울 체감 <strong>' + t + '℃</strong> · ' + wmoText(w.code) +
        ' · 강수 ' + fmt1(w.precip || 0) + 'mm · 바람 ' + fmt1(w.wind || 0) + ' m/s';
      var d = new Date();
      sub.textContent = 'Open-Meteo 실시간 · ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') +
        ' 갱신 · ' + (isBadWeather(w) ? '실내 주파수를 권하는 날씨' : '나가기 좋은 날씨');
    } else if (state.weatherFailed) {
      main.textContent = '날씨를 불러오지 못했어요 — 실시간 날씨 없이 기본 편성 멘트로 재생합니다.';
      sub.textContent = 'Open-Meteo 연결 실패 · 잠시 후 새로고침하면 다시 시도합니다';
    }
  }

  /* ────────────────────────── 방송 멘트 ────────────────────────── */
  function findIndoorAnchor(st) {
    // 지금 주파수보다 오른쪽에 있는 '실내' 카테고리 1위(앵커)를 먼저 찾고, 없으면 왼쪽에서 찾는다.
    var i;
    for (i = state.idx + 1; i < stations.length; i++) {
      var s = stations[i];
      if (s.rank === 1 && s.comfort === 'indoor') return s;
    }
    for (i = state.idx - 1; i >= 0; i--) {
      var p = stations[i];
      if (p.rank === 1 && p.comfort === 'indoor') return p;
    }
    return null;
  }
  function anchorOf(st) {
    var cat = catById[st.categoryId];
    return stations[idxByFreq[String(cat.anchor)]];
  }
  function rankAt(st, rank) {
    var cat = catById[st.categoryId];
    for (var i = 0; i < stations.length; i++) {
      if (stations[i].categoryId === cat.id && stations[i].rank === rank) return stations[i];
    }
    return null;
  }
  function defaultReversal(st) {
    // 날씨 API 실패 시에도 항상 보여 줄 정직한 기본 멘트
    var anchor = anchorOf(st);
    if (st.rank === 1) {
      var nxt = findIndoorAnchor(st);
      if (!nxt) return '다이얼을 한 칸 옆으로 돌리면 같은 카테고리 2위 주파수가 나와요.';
      return 'AI 1위 ' + st.categoryShort + ' ' + st.name + '보다 한 칸 옆 ' + nxt.freqText + ', ' +
        nxt.categoryShort + ' 1위 ' + nxt.name + '도 함께 들어 보세요.';
    }
    return 'AI 1위는 ' + anchor.freqText + ' ' + anchor.name + ' — 다이얼 한 칸 옆 ' + st.freqText +
      ' ' + st.categoryShort + ' ' + st.rank + '위 ' + st.name + '.';
  }
  function reversalText(st) {
    var w = state.weather;
    if (!w) return defaultReversal(st);
    var ws = weatherSentence(w);
    var bad = isBadWeather(w);
    var anchor = anchorOf(st);
    if (st.rank === 1) {
      if (bad) {
        var indoor = findIndoorAnchor(st);
        if (indoor && indoor.freqText !== st.freqText) {
          var hop = indoor.categoryId === st.categoryId ? '' : '한 칸 옆 ';
          return '지금 ' + ws + '. AI 1위 ' + st.categoryShort + ' ' + st.name + '보다 ' + hop +
            indoor.freqText + ' ' + indoor.categoryShort + ' 1위 ' + josa(indoor.name, '이', '가') + ' 지금 날씨에 맞아요.';
        }
        if (st.comfort === 'outdoor') {
          return '지금 ' + ws + '. ' + josa(st.name, '은', '는') + ' 야외 — 비·추위를 피하려면 다이얼을 한 칸 옆으로 돌려 보세요.';
        }
        return '지금 ' + ws + '. 오늘은 ' + st.name + ' 같은 실내 주파수가 맞는 날이에요.';
      }
      var second = rankAt(st, 2);
      return '지금 ' + ws + ' — 나가기 좋은 날이에요. AI 1위 ' + st.name + ' 그대로 좋고, 한 칸 옆 ' +
        (second ? second.freqText + ' ' + st.categoryShort + ' 2위 ' + second.name : '2위 주파수') + '도 함께 봐요.';
    }
    // 2~6위
    if (bad && st.comfort === 'outdoor') {
      var ind = findIndoorAnchor(st);
      if (ind) {
        return '지금 ' + ws + '. ' + st.categoryShort + ' ' + st.rank + '위 ' + josa(st.name, '은', '는') + ' 야외라 지금은 ' +
          ind.freqText + ' ' + ind.categoryShort + ' 1위 ' + ind.name + ' 쪽이 나아요.';
      }
    }
    return '지금 ' + ws + '. ' + st.categoryShort + ' ' + st.rank + '위 ' + st.name + '. AI 1위는 ' +
      anchor.freqText + ' ' + anchor.name + ' — 날씨가 바뀌면 그쪽으로 돌아가세요.';
  }
  var RANK1_LEAD = ['AI 여섯 곳이 가장 많이 말한', 'AI 여섯 곳이 입을 모은', '이번 주 AI 답변에 가장 자주 나온'];
  function sameCatOf(st) { return stations.filter(function (s) { return s.categoryId === st.categoryId; }); }
  function introLine(st) {
    var h = S.kstParts(new Date()).h;
    return {
      cap: '치직— ' + st.freqText + ' MHz · ' + st.bandLabel + ' ' + st.bandName + ' · ' + st.categoryShort,
      say: S.hourText(h) + ', ' + st.bandName + ' 밴드. ' + st.freqText + ' MHz입니다.'
    };
  }
  function mainLine(st) {
    var f = S.stationFacts(st, sameCatOf(st));
    var say;
    if (st.rank === 1) {
      say = RANK1_LEAD[idxByFreq[st.freqText] % RANK1_LEAD.length] + ' ' + st.categoryShort + ' 1위, ' + st.name + '.';
      if (f.below) say += ' 2위 ' + f.below.name + '보다 ' + fmt1(f.gapBelow) + '점 앞서요.';
    } else {
      say = st.categoryShort + ' ' + st.rank + '위, ' + st.name + '.';
      if (f.above) say += ' ' + f.above.rank + '위 ' + josa(f.above.name, '과', '와') + '는 ' + fmt1(f.gapAbove) + '점 차예요.';
    }
    if (f.move.kind === 'up') say += ' 지난주보다 ' + S.steps(f.move.n) + ' 올라왔어요.';
    else if (f.move.kind === 'down') say += ' 지난주보다 ' + S.steps(f.move.n) + ' 내려갔어요.';
    return { cap: say + ' (GenRank 점수 ' + fmt1(st.score) + ')', say: say };
  }
  function outroLine(st) {
    if (state.autoMode === 'auto30') {
      var nx = stations[(idxByFreq[st.freqText] + 1) % stations.length];
      var t = '다음은 한 칸 옆 ' + nx.freqText + ', ' + nx.categoryShort + ' ' + nx.rank + '위 ' + nx.name + '.';
      return { cap: t, say: t };
    }
    return { cap: '계속 듣기 — 다이얼을 돌리면 다른 주파수 이야기가 이어져요.', say: '다이얼을 돌리면 다른 주파수 이야기가 이어져요.' };
  }
  function broadcastScript(st) {
    var rev = reversalText(st);
    var intro = introLine(st);
    return [
      { cap: intro.cap, say: null, hold: 1400 },
      { cap: intro.cap.replace('치직— ', ''), say: intro.say },
      mainLine(st),
      { cap: rev, say: rev },
      outroLine(st)
    ];
  }

  /* ────────────────────────── TTS ────────────────────────── */
  var ttsSupported = ('speechSynthesis' in window) && ('SpeechSynthesisUtterance' in window);
  var VOICE_KEY = 'genrank-radio:voice:v1';
  var koVoices = [];
  var koVoice = null;
  function loadVoicePrefs() {
    try {
      var p = JSON.parse(localStorage.getItem(VOICE_KEY) || '{}') || {};
      if (typeof p.name === 'string') state.voiceName = p.name;
      if (typeof p.rate === 'number' && p.rate >= 0.7 && p.rate <= 1.4) state.rate = p.rate;
    } catch (e) {}
  }
  function saveVoicePrefs() {
    try { localStorage.setItem(VOICE_KEY, JSON.stringify({ name: state.voiceName, rate: state.rate })); } catch (e) {}
  }
  function pickVoice() {
    if (!ttsSupported) return;
    var vs = window.speechSynthesis.getVoices() || [];
    koVoices = vs.filter(function (v) { return /^ko/i.test(v.lang || ''); })
      .sort(function (a, b) { return S.rankVoice(b) - S.rankVoice(a); });
    koVoice = null;
    if (state.voiceName) {
      for (var i = 0; i < koVoices.length; i++) { if (koVoices[i].name === state.voiceName) { koVoice = koVoices[i]; break; } }
    }
    if (!koVoice) koVoice = S.pickKoVoice(koVoices);
    renderVoiceSelect();
  }
  function renderVoiceSelect() {
    var sel = $('voiceSelect');
    if (!sel) return;
    var html = '<option value="">자동 선택' + (koVoice && !state.voiceName ? ' (' + esc(koVoice.name) + ')' : '') + '</option>';
    koVoices.forEach(function (v) {
      html += '<option value="' + esc(v.name) + '"' + (state.voiceName === v.name ? ' selected' : '') + '>' + esc(v.name) + '</option>';
    });
    sel.innerHTML = html;
    sel.disabled = !ttsSupported || koVoices.length === 0;
    var note = $('voiceNote');
    if (note) {
      note.textContent = !ttsSupported ? '이 브라우저는 음성 읽기를 지원하지 않아요.'
        : koVoices.length === 0 ? '이 기기에 한국어 음성이 없어 기본 음성으로 읽어요. 운영체제 설정에서 한국어 음성을 추가하면 더 자연스러워요.'
        : '한국어 음성 ' + koVoices.length + '개 · 자연스러운 목소리를 먼저 골라 둬요.';
    }
    Array.prototype.forEach.call(document.querySelectorAll('#rateSwitch [data-rate]'), function (b) {
      b.setAttribute('aria-pressed', Math.abs(Number(b.getAttribute('data-rate')) - state.rate) < 0.01 ? 'true' : 'false');
    });
  }
  if (ttsSupported) {
    loadVoicePrefs();
    pickVoice();
    if (window.speechSynthesis.addEventListener) window.speechSynthesis.addEventListener('voiceschanged', pickVoice);
    else window.speechSynthesis.onvoiceschanged = pickVoice;
  }
  function stopSpeech() {
    if (ttsSupported) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    engine.duck(false);
  }
  // 문장 단위로 차례로 읽고, 다 읽으면 done(). 끝 신호가 오지 않아도 추정 시간 뒤 넘어간다.
  function speakLine(text, done, force) {
    var token = state.bcToken;
    var parts = S.splitSentences(S.sayify(text));
    var i = 0;
    if (!ttsSupported || (!state.soundOn && !force) || !parts.length) { later(done, S.estimateMs(text, state.rate)); return; }
    engine.duck(true);
    function nextPart() {
      if (token !== state.bcToken) return;
      if (i >= parts.length) { engine.duck(false); done(); return; }
      var part = parts[i++];
      var finished = false;
      function fin() { if (finished) return; finished = true; if (token === state.bcToken) later(nextPart, 220); }
      try {
        var u = new SpeechSynthesisUtterance(part);
        u.lang = 'ko-KR'; u.rate = state.rate; u.pitch = 1;
        if (koVoice) u.voice = koVoice;
        u.onend = fin; u.onerror = fin;
        window.speechSynthesis.speak(u);
      } catch (e) { fin(); return; }
      later(fin, S.estimateMs(part, state.rate) * 2 + 1500);   // onend 를 놓치는 브라우저 대비
    }
    nextPart();
  }
  function speakSample() {
    if (!ttsSupported) return;
    clearTimers();
    try { window.speechSynthesis.cancel(); } catch (e) {}
    var st = stations[state.idx];
    speakLine(st.freqText + ' MHz, ' + st.categoryShort + ' ' + st.rank + '위 ' + st.name + '. 이 목소리로 방송할게요.', function () {}, true);
  }
  function noteTts() {
    var n = $('ttsNote');
    if (!n) return;
    if (!ttsSupported) {
      n.textContent = '이 브라우저는 음성 읽기(TTS)를 지원하지 않아 자막으로만 방송됩니다.';
      n.classList.remove('hidden'); n.classList.add('warn');
    } else if (engine.supported === false) {
      n.textContent = '이 브라우저는 Web Audio를 지원하지 않아 소리 없이 자막으로만 방송됩니다.';
      n.classList.remove('hidden'); n.classList.add('warn');
    } else if (!state.soundOn) {
      n.textContent = '「소리 켜기」를 누르면 정전기·환경음·짧은 방송 멘트가 들립니다. (브라우저 자동재생 정책 때문에 버튼을 눌러야 소리가 켜져요.)';
      n.classList.remove('hidden'); n.classList.remove('warn');
    } else {
      n.classList.add('hidden');
    }
  }

  /* ────────────────────────── 방송 실행 ────────────────────────── */
  function idleCaption(st) {
    var cap = $('bcCaption');
    if (cap) cap.textContent = '치직— ' + st.freqText + ' MHz · 방송을 들으려면 「소리 켜기」를 누르세요.';
    var timeEl = $('bcTime'), barEl = $('bcBar');
    if (timeEl) timeEl.textContent = '대기 중';
    if (barEl) barEl.style.width = '0%';
  }
  function runBroadcast(st) {
    clearTimers();
    stopSpeech();
    var token = state.bcToken;
    var script = broadcastScript(st);
    var est = 0;
    script.forEach(function (step) { est += step.say ? S.estimateMs(S.sayify(step.say), state.rate) + 300 : (step.hold || 1500); });
    state.broadcastStart = Date.now();
    state.broadcastDur = est;
    var capEl = $('bcCaption'), timeEl = $('bcTime'), barEl = $('bcBar');
    function setCap(t) { if (capEl) capEl.textContent = t; }
    var totalSec = Math.max(1, Math.round(est / 1000));
    function tick() {
      if (token !== state.bcToken) return;
      var el = Date.now() - state.broadcastStart;
      var pct = Math.min(100, (el / state.broadcastDur) * 100);
      if (barEl) barEl.style.width = pct.toFixed(1) + '%';
      if (timeEl) timeEl.textContent = Math.min(totalSec, Math.floor(el / 1000)) + ' / ' + totalSec + '초';
      state.rafId = requestAnimationFrame(tick);
    }
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = requestAnimationFrame(tick);
    var i = 0;
    function step() {
      if (token !== state.bcToken) return;
      if (i >= script.length) { finish(); return; }
      var cur = script[i++];
      setCap(cur.cap);
      if (cur.say) speakLine(cur.say, function () { if (token === state.bcToken) later(step, 250); });
      else later(step, cur.hold || 1500);
    }
    function finish() {
      if (state.rafId) { cancelAnimationFrame(state.rafId); state.rafId = 0; }
      if (barEl) barEl.style.width = '100%';
      if (timeEl) timeEl.textContent = '방송 끝 · 환경음 계속';
      engine.duck(false);
      if (state.autoMode === 'auto30') {
        var wait = Math.max(5000, 30000 - (Date.now() - state.broadcastStart));
        setCap('내일 아침 이 주파수로 깨워 드릴까요? 「모닝 알람 .ics」로 저장할 수 있어요. 잠시 뒤 다이얼이 한 칸 옆으로 넘어가요…');
        later(function () { select(state.idx + 1); }, wait);
      } else {
        setCap('계속 듣기 — 환경음이 이어지고 있어요. 내일 아침 이 주파수로 깨우려면 「모닝 알람 .ics」를 눌러요.');
      }
    }
    step();
  }

  /* ────────────────────────── UI 렌더 ────────────────────────── */
  function renderBandTabs(st) {
    var wrap = $('bandTabs');
    if (!wrap) return;
    var html = '';
    DATA.bands.forEach(function (b) {
      html += '<button class="band-tab" type="button" role="tab" data-band="' + esc(b.id) + '" aria-selected="' +
        (b.id === st.bandId ? 'true' : 'false') + '">' + esc(b.label) + '<small>' + esc(b.name) + '</small></button>';
    });
    wrap.innerHTML = html;
  }
  function renderCatPills(st) {
    var wrap = $('catPills');
    if (!wrap) return;
    var band = bandById[st.bandId];
    var html = '';
    band.categories.forEach(function (cid) {
      var c = catById[cid];
      html += '<button class="cat-pill" type="button" data-cat="' + esc(c.id) + '" aria-pressed="' +
        (c.id === st.categoryId ? 'true' : 'false') + '">' + esc(c.short) +
        '<span class="pill-meta">' + c.anchor.toFixed(1) + '</span></button>';
    });
    wrap.innerHTML = html;
  }
  function renderScale(st) {
    var wrap = $('tuneScaleInner');
    if (!wrap) return;
    var band = bandById[st.bandId];
    var bandStations = stations.filter(function (s) { return s.bandId === band.id; });
    var min = band.rangeStart - 0.05, max = band.rangeEnd + 0.05;
    function pos(freq) { return ((freq - min) / (max - min)) * 100; }
    var html = '';
    bandStations.forEach(function (s) {
      var p = pos(s.freq);
      var cls = 'tick' + (s.rank === 1 ? ' major' : '');
      html += '<span class="' + cls + '" style="left:' + p.toFixed(2) + '%"></span>';
      if (s.rank === 1) {
        html += '<span class="tick-label" style="left:' + p.toFixed(2) + '%">' + s.freqText + '</span>';
      }
    });
    var sp = pos(st.freq);
    var edge = sp < 12 ? ' edge-left' : (sp > 88 ? ' edge-right' : '');
    html += '<span class="scale-station' + edge + '" style="left:' + sp.toFixed(2) + '%">' + esc(st.name) + '</span>';
    html += '<span class="scale-mark" style="left:' + pos(st.freq).toFixed(2) + '%"></span>';
    wrap.innerHTML = html;
    wrap.dataset.min = min; wrap.dataset.max = max;
  }
  function renderRankList(st) {
    var wrap = $('rankList');
    if (!wrap) return;
    var cat = catById[st.categoryId];
    var items = stations.filter(function (s) { return s.categoryId === cat.id; });
    var html = '';
    items.forEach(function (s) {
      var cur = s.freqText === st.freqText;
      var delta = '';
      if (s.prevRank != null && s.prevRank !== s.rank) {
        var d = s.prevRank - s.rank;
        delta = ' <span class="' + (d > 0 ? 'delta-up' : 'delta-down') + '">' + (d > 0 ? '▲' + d : '▼' + (-d)) + '</span>';
      }
      html += '<li class="rank-item' + (cur ? ' current' : '') + '">' +
        '<span class="rank-no">' + s.rank + '위</span>' +
        '<div class="r-main"><span class="r-name">' + esc(s.name) + delta + '</span>' +
        '<span class="r-sub">' + s.freqText + ' MHz · GenRank 점수 ' + fmt1(s.score) + '</span></div>' +
        '<a class="r-link" href="' + esc(safeUrl(s.url)) + '" target="_blank" rel="noopener">GenRank 원본</a>' +
        '<a class="r-link" href="' + esc(stationUrl(s)) + '">주파수 페이지</a>' +
        '</li>';
    });
    wrap.innerHTML = html;
  }
  function renderStationDetail(st, keepBroadcast) {
    // 탭·필·스케일·순위표
    renderBandTabs(st);
    renderCatPills(st);
    renderScale(st);
    renderRankList(st);

    var t = $('freqBig'); if (t) t.textContent = st.freqText;
    var kn = $('capFreq'); if (kn) kn.textContent = st.freqText;
    var rankEl = $('stationRank'); if (rankEl) rankEl.textContent = st.categoryShort + ' ' + st.rank + '위';
    var nameEl = $('stationName'); if (nameEl) nameEl.textContent = st.name;
    var metaEl = $('stationMeta');
    if (metaEl) {
      metaEl.innerHTML = esc(st.bandLabel + ' ' + st.bandName + ' · ' + st.categoryName) +
        ' · <a href="' + esc(safeUrl(st.url)) + '" target="_blank" rel="noopener">GenRank 「' + esc(st.name) + '」 상세 페이지</a>' +
        ' · <a href="' + esc(safeUrl(st.categoryUrl)) + '" target="_blank" rel="noopener">' + esc(st.categoryName) + ' 전체 순위</a>';
    }
    var scoreEl = $('stationScore');
    if (scoreEl) {
      var prevTxt = st.prevRank == null ? '지난주 순위 미확인'
        : st.prevRank === st.rank ? '지난주와 같은 순위'
        : '지난주 ' + st.prevRank + '위 → 이번 주 ' + st.rank + '위';
      scoreEl.innerHTML = 'GenRank 점수 <strong>' + fmt1(st.score) + '</strong> · 측정 주 ' + esc(DATA.week) + ' · ' +
        esc(prevTxt) + ' · <a href="' + esc(stationUrl(st)) + '">이 주파수 전용 페이지</a>';
    }
    var weekEl = $('stationWeek');
    if (weekEl) {
      weekEl.textContent = '이번 주 한 줄 — ' + S.weekLine(st, sameCatOf(st));
    }
    var rev = $('reversalLine');
    if (rev) {
      var txt = reversalText(st);
      rev.textContent = '「' + txt + '」';
    }
    // knob 회전: 88.1 → -135°, 107.9 → +135°
    var pointer = $('knobPointer');
    if (pointer) {
      var ang = -135 + ((st.freq - 88.1) / (108.0 - 88.1)) * 270;
      pointer.setAttribute('transform', 'rotate(' + ang.toFixed(1) + ' 100 100)');
    }
    // 이전/다음 링크
    var prev = $('prevBtn'), next = $('nextBtn');
    if (prev) { var ps = stations[(state.idx - 1 + stations.length) % stations.length]; prev.textContent = '◀ ' + ps.freqText; prev.setAttribute('aria-label', ps.freqText + ' ' + ps.name); }
    if (next) { var ns = stations[(state.idx + 1) % stations.length]; next.textContent = ns.freqText + ' ▶'; next.setAttribute('aria-label', ns.freqText + ' ' + ns.name); }
    // 문서 제목
    document.title = st.freqText + ' MHz · ' + st.categoryShort + ' ' + st.rank + '위 ' + st.name + ' — 주파수 한 칸 옆';
    // 공유/ics 라벨
    var icsBtn = $('icsBtn');
    if (icsBtn) icsBtn.textContent = '모닝 알람 .ics (' + st.freqText + ')';
    var shareBtn = $('shareBtn');
    if (shareBtn) shareBtn.textContent = '이 주파수 링크 복사';
    // URL 동기화
    try {
      history.replaceState(null, '', location.pathname + '?band=' + encodeURIComponent(st.bandId) + '&fm=' + encodeURIComponent(st.freqText));
    } catch (e) {}
    // 위키백과 배경
    loadWiki(st);
    // 프리셋 표시 갱신
    renderPresets();
    if (!keepBroadcast) noteTts();
  }

  function renderPresets() {
    var wrap = $('presetRow');
    if (!wrap) return;
    var html = '';
    [1, 2, 3].forEach(function (n) {
      var p = state.presets[n];
      var active = p && p.fm === stations[state.idx].freqText;
      var label = p ? (n + ' · ' + p.fm + ' MHz') : (n + ' · 비어 있음');
      var sub = p ? (p.name || '') : (state.saveMode ? '눌러서 현재 주파수 저장' : '눌러서 저장');
      html += '<button class="preset-btn" type="button" data-preset="' + n + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        esc(label) + '<small>' + esc(sub) + '</small></button>';
    });
    wrap.innerHTML = html;
  }

  /* ────────────────────────── 위키백과 배경 한 줄 ────────────────────────── */
  function loadWiki(st) {
    var el = $('wikiLine');
    if (!el) return;
    state.wikiSeq += 1;
    var seq = state.wikiSeq;
    if (!st.wiki) {
      el.textContent = st.name + ' — 위키백과 문서 제목이 연결되지 않은 항목은 배경 이야기를 건너뜁니다.';
      el.classList.add('muted');
      return;
    }
    el.textContent = '위키백과에서 「' + st.wiki + '」 배경을 불러오는 중…';
    el.classList.remove('muted');
    fetch('https://ko.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(st.wiki) + '?redirect=true')
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (j) {
        if (seq !== state.wikiSeq) return;
        var ex = (j && j.extract) ? j.extract.trim() : '';
        if (!ex) throw new Error('empty');
        var first = ex.split(/\n+/)[0];
        if (first.length > 170) first = first.slice(0, 168).trim() + '…';
        var wurl = safeUrl(j.content_urls && j.content_urls.desktop ? j.content_urls.desktop.page : '');
        if (wurl === '#' || !/^https:\/\/ko\.(m\.)?wikipedia\.org\//.test(wurl)) wurl = 'https://ko.wikipedia.org/wiki/' + encodeURIComponent(st.wiki);
        el.innerHTML = esc(first) + ' <a href="' + esc(wurl) + '" target="_blank" rel="noopener">위키백과에서 더 보기</a>';
      })
      .catch(function () {
        if (seq !== state.wikiSeq) return;
        el.textContent = '위키백과 배경을 불러오지 못했어요 — 이 항목은 배경 한 줄 없이 재생합니다.';
        el.classList.add('muted');
      });
  }

  /* ────────────────────────── 선택 · 이동 ────────────────────────── */
  function select(i, opts) {
    opts = opts || {};
    var n = stations.length;
    var idx = ((i % n) + n) % n;
    var st = stations[idx];
    state.idx = idx;
    renderStationDetail(st);
    // 소리: 정전기 버스트 → 맑은 튜닝음 → 밴드/장소 환경음 크로스페이드
    if (state.soundOn) {
      engine.burst();
      engine.ping();
      ambientSoon(st.ambient, 0.5, 1.0, 180);
    }
    if (opts.broadcast === false) return;
    if (state.soundOn) runBroadcast(st);
    else { clearTimers(); idleCaption(st); }
  }
  function selectByFreq(freqText, opts) {
    if (idxByFreq[freqText] == null) return false;
    select(idxByFreq[freqText], opts);
    return true;
  }

  /* ────────────────────────── 다이얼 드래그 ────────────────────────── */
  function bindKnob() {
    var knob = $('knob');
    if (!knob) return;
    var dragging = false, lastX = 0, lastY = 0, accum = 0;
    knob.addEventListener('pointerdown', function (e) {
      dragging = true; lastX = e.clientX; lastY = e.clientY; accum = 0;
      try { knob.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    knob.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      accum += dx - dy;  // 오른쪽/위로 돌리면 오른쪽 주파수
      var step = 22;
      while (accum >= step) { accum -= step; previewMove(+1); }
      while (accum <= -step) { accum += step; previewMove(-1); }
    });
    function end(e) {
      if (!dragging) return;
      dragging = false;
      try { knob.releasePointerCapture(e.pointerId); } catch (err) {}
      commitPreview();
    }
    knob.addEventListener('pointerup', end);
    knob.addEventListener('pointercancel', end);
  }
  function bindScale() {
    var scale = $('tuneScale');
    if (!scale) return;
    var dragging = false, inner = $('tuneScaleInner');
    function fromX(clientX) {
      var r = scale.getBoundingClientRect();
      var innerRect = inner.getBoundingClientRect();
      var x = (clientX - innerRect.left) / innerRect.width;
      x = Math.max(0, Math.min(1, x));
      var min = parseFloat(inner.dataset.min), max = parseFloat(inner.dataset.max);
      var targetFreq = min + x * (max - min);
      var st = stations[state.idx];
      var bandStations = stations.filter(function (s) { return s.bandId === st.bandId; });
      var best = bandStations[0], bd = Infinity;
      bandStations.forEach(function (s) { var d = Math.abs(s.freq - targetFreq); if (d < bd) { bd = d; best = s; } });
      return best;
    }
    scale.addEventListener('pointerdown', function (e) {
      dragging = true;
      try { scale.setPointerCapture(e.pointerId); } catch (err) {}
      var s = fromX(e.clientX);
      if (s.freqText !== stations[state.idx].freqText) previewTo(s.freqText);
      e.preventDefault();
    });
    scale.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var s = fromX(e.clientX);
      if (s.freqText !== stations[state.idx].freqText) previewTo(s.freqText);
    });
    function end(e) {
      if (!dragging) return;
      dragging = false;
      try { scale.releasePointerCapture(e.pointerId); } catch (err) {}
      commitPreview();
    }
    scale.addEventListener('pointerup', end);
    scale.addEventListener('pointercancel', end);
  }
  var pendingBroadcast = false;
  function previewMove(delta) {
    var n = stations.length;
    var idx = ((state.idx + delta) % n + n) % n;
    previewTo(stations[idx].freqText);
  }
  function previewTo(freqText) {
    if (idxByFreq[freqText] == null) return;
    pendingBroadcast = true;
    select(idxByFreq[freqText], { broadcast: false });
    if (state.soundOn) { engine.burst(); }
  }
  function commitPreview() {
    if (!pendingBroadcast) return;
    pendingBroadcast = false;
    var st = stations[state.idx];
    if (state.soundOn) {
      engine.ping(); ambientSoon(st.ambient, 0.4, 0.8, 120);
      runBroadcast(st);
    } else { clearTimers(); idleCaption(st); }
  }

  /* ────────────────────────── 프리셋 ────────────────────────── */
  var PRESET_KEY = 'genrank-radio:presets:v1';
  function loadPresets() {
    try { state.presets = JSON.parse(localStorage.getItem(PRESET_KEY) || '{}') || {}; } catch (e) { state.presets = {}; }
  }
  function savePresets() {
    try { localStorage.setItem(PRESET_KEY, JSON.stringify(state.presets)); } catch (e) {}
  }
  function bindPresets() {
    var row = $('presetRow');
    if (row) {
      row.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-preset]');
        if (!btn) return;
        var n = btn.getAttribute('data-preset');
        var st = stations[state.idx];
        if (state.saveMode || !state.presets[n]) {
          state.presets[n] = { band: st.bandId, fm: st.freqText, name: st.categoryShort + ' ' + st.rank + '위 ' + st.name };
          savePresets();
          state.saveMode = false;
          var sb = $('presetSave');
          if (sb) { sb.setAttribute('aria-pressed', 'false'); sb.textContent = '프리셋 저장'; }
          toast('프리셋 ' + n + '번에 ' + st.freqText + ' MHz 를 저장했어요.');
        } else {
          var p = state.presets[n];
          if (p.fm && idxByFreq[p.fm] != null) select(idxByFreq[p.fm]);
        }
        renderPresets();
      });
    }
    var saveBtn = $('presetSave');
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        state.saveMode = !state.saveMode;
        saveBtn.setAttribute('aria-pressed', state.saveMode ? 'true' : 'false');
        saveBtn.textContent = state.saveMode ? '저장할 번호를 누르세요' : '프리셋 저장';
        renderPresets();
      });
    }
  }
  var toastTimer = 0;
  function toast(msg) {
    var el = $('shareToast');
    if (!el) return;
    el.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { if (el.textContent === msg) el.textContent = ''; }, 3200);
  }

  /* ────────────────────────── 수면 타이머 ────────────────────────── */
  var sleepInterval = 0;
  function startSleep(minutes) {
    stopSleep(true);
    state.sleepUntil = Date.now() + minutes * 60000;
    var el = $('sleepStatus');
    if (el) el.textContent = '수면 타이머 ' + minutes + '분 — ' + minutes + ':00 남음';
    sleepInterval = setInterval(function () {
      var left = state.sleepUntil - Date.now();
      if (left <= 0) { finishSleep(); return; }
      var m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
      var e2 = $('sleepStatus');
      if (e2) e2.textContent = '수면 타이머 — ' + m + ':' + String(s).padStart(2, '0') + ' 남음';
    }, 1000);
  }
  function stopSleep(silent) {
    if (sleepInterval) { clearInterval(sleepInterval); sleepInterval = 0; }
    state.sleepUntil = 0;
    if (!silent) {
      var el = $('sleepStatus');
      if (el) el.textContent = '수면 타이머를 껐어요.';
    }
  }
  function finishSleep() {
    stopSleep(true);
    stopSpeech();
    clearTimers();
    if (state.soundOn) { engine.fadeOutAll(3); }
    state.soundOn = false;
    updateSoundButton();
    var el = $('sleepStatus');
    if (el) el.textContent = '수면 타이머가 끝났어요 — 소리를 끄고 환경음을 멈췄어요. 잘 자요.';
    var cap = $('bcCaption');
    if (cap) cap.textContent = '수면 타이머 종료 — 소리를 끄고 환경음을 멈췄어요.';
  }

  /* ────────────────────────── .ics 모닝 알람 ────────────────────────── */
  function buildIcs(st) {
    return S.buildIcs({ st: st, week: DATA.week, link: shareUrl(st), now: new Date(), hour: 7 });
  }
  function downloadIcs() {
    var st = stations[state.idx];
    var blob = new Blob([buildIcs(st)], { type: 'text/calendar;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'genrank-radio-' + st.freqSlug + '.ics';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast('한국 시간 아침 7시 알람 파일(.ics)을 내려받았어요.');
  }
  function copyShare() {
    var st = stations[state.idx];
    var url = shareUrl(st);
    function done() { toast('링크를 복사했어요 — ' + url); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(function () { window.prompt('이 링크를 복사하세요', url); });
    } else {
      window.prompt('이 링크를 복사하세요', url);
    }
  }

  /* ────────────────────────── 소리 버튼 ────────────────────────── */
  function updateSoundButton() {
    var b = $('soundToggle');
    if (!b) return;
    b.textContent = state.soundOn ? '소리 끄기' : '소리 켜기';
    b.setAttribute('aria-pressed', state.soundOn ? 'true' : 'false');
    b.classList.toggle('btn-key', !state.soundOn);
    noteTts();
  }
  function toggleSound() {
    if (!engine.supported) { noteTts(); return; }
    var st = stations[state.idx];
    if (state.soundOn) {
      state.soundOn = false;
      engine.stopAmbient(0.3);
      stopSpeech();
      clearTimers();
      updateSoundButton();
      var cap = $('bcCaption');
      if (cap) cap.textContent = '소리를 껐어요. 다시 켜면 지금 주파수 방송이 처음부터 나와요.';
      return;
    }
    engine.ensure();
    engine.resume();
    engine.setVolume(state.volume);
    state.soundOn = true;
    updateSoundButton();
    engine.burst();
    engine.ping();
    ambientSoon(st.ambient, 0.3, 1.0, 150);
    runBroadcast(st);
  }

  /* ────────────────────────── 이벤트 바인딩 ────────────────────────── */
  function bindEvents() {
    document.addEventListener('click', function (e) {
      var tab = e.target.closest('[data-band]');
      if (tab && tab.classList.contains('band-tab')) {
        var band = bandById[tab.getAttribute('data-band')];
        if (band) selectByFreq(String(band.rangeStart));
        return;
      }
      var pill = e.target.closest('[data-cat]');
      if (pill && pill.classList.contains('cat-pill')) {
        var c = catById[pill.getAttribute('data-cat')];
        if (c) selectByFreq(String(c.anchor));
        return;
      }
      var freqLink = e.target.closest('[data-freq-link]');
      if (freqLink) {
        e.preventDefault();
        selectByFreq(freqLink.getAttribute('data-freq-link'));
      }
    });
    var prev = $('prevBtn'), next = $('nextBtn'), tuneNext = $('tuneNextBtn');
    if (prev) prev.addEventListener('click', function () { select(state.idx - 1); });
    if (next) next.addEventListener('click', function () { select(state.idx + 1); });
    if (tuneNext) tuneNext.addEventListener('click', function () { select(state.idx + 1); });

    var sound = $('soundToggle');
    if (sound) sound.addEventListener('click', toggleSound);
    var vol = $('volume');
    if (vol) {
      vol.addEventListener('input', function () {
        state.volume = Math.max(0, Math.min(1, Number(vol.value) / 100));
        engine.setVolume(state.volume);
        var lab = $('volLabel');
        if (lab) lab.textContent = Math.round(state.volume * 100) + '%';
      });
    }
    var modeWrap = $('modeSwitch');
    if (modeWrap) {
      modeWrap.addEventListener('click', function (e) {
        var b = e.target.closest('[data-mode]');
        if (!b) return;
        state.autoMode = b.getAttribute('data-mode');
        Array.prototype.forEach.call(modeWrap.querySelectorAll('[data-mode]'), function (x) {
          x.setAttribute('aria-pressed', x.getAttribute('data-mode') === state.autoMode ? 'true' : 'false');
        });
        var note = $('modeNote');
        if (note) note.textContent = state.autoMode === 'auto30' ? '방송이 끝나면 30초 주기로 한 칸 옆으로 자동 이동' : '자동 이동 없이 환경음을 계속 재생';
      });
    }
    var vsel = $('voiceSelect');
    if (vsel) {
      vsel.addEventListener('change', function () {
        state.voiceName = vsel.value;
        saveVoicePrefs();
        pickVoice();
        speakSample();
      });
    }
    var rateWrap = $('rateSwitch');
    if (rateWrap) {
      rateWrap.addEventListener('click', function (e) {
        var b = e.target.closest('[data-rate]');
        if (!b) return;
        state.rate = Number(b.getAttribute('data-rate')) || 1;
        saveVoicePrefs();
        renderVoiceSelect();
        speakSample();
      });
    }
    var vtest = $('voiceTest'); if (vtest) vtest.addEventListener('click', speakSample);
    var s15 = $('sleep15'), s30 = $('sleep30'), sc = $('sleepCancel');
    if (s15) s15.addEventListener('click', function () { startSleep(15); });
    if (s30) s30.addEventListener('click', function () { startSleep(30); });
    if (sc) sc.addEventListener('click', function () { stopSleep(); });
    var ics = $('icsBtn'); if (ics) ics.addEventListener('click', downloadIcs);
    var share = $('shareBtn'); if (share) share.addEventListener('click', copyShare);

    document.addEventListener('keydown', function (e) {
      var tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') { select(state.idx - 1); e.preventDefault(); }
      if (e.key === 'ArrowRight') { select(state.idx + 1); e.preventDefault(); }
    });
  }

  /* ────────────────────────── 시작 ────────────────────────── */
  function init() {
    loadPresets();
    bindEvents();
    bindKnob();
    bindScale();
    bindPresets();

    // 시작 주파수: ?fm=88.1 우선, 없으면 ?band= 첫 앵커, 없으면 88.1
    var params = new URLSearchParams(location.search);
    var fm = params.get('fm');
    var bandParam = params.get('band');
    var startIdx = 0;
    if (fm && idxByFreq[fm] != null) startIdx = idxByFreq[fm];
    else if (bandParam && bandById[bandParam]) startIdx = idxByFreq[String(bandById[bandParam].rangeStart)] || 0;
    else {
      var bd = document.body.getAttribute('data-band');
      var bf = document.body.getAttribute('data-freq');
      if (bf && idxByFreq[bf] != null) startIdx = idxByFreq[bf];
      else if (bd && bandById[bd]) startIdx = idxByFreq[String(bandById[bd].rangeStart)] || 0;
    }
    // 볼륨·모드 초기 표시
    var vol = $('volume'); if (vol) vol.value = Math.round(state.volume * 100);
    Array.prototype.forEach.call(document.querySelectorAll('#modeSwitch [data-mode]'), function (x) {
      x.setAttribute('aria-pressed', x.getAttribute('data-mode') === state.autoMode ? 'true' : 'false');
    });
    state.idx = startIdx;
    select(startIdx, { broadcast: false });
    updateSoundButton();
    // 첫 방송 자막은 정적으로 들어 있는 문장을 그대로 두고, 방송은 소리를 켰을 때 시작
    idleCaption(stations[startIdx]);
    renderVoiceSelect();
    loadWeather();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
