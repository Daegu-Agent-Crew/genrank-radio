// app.js 연기 테스트: 작은 가짜 DOM·Web Audio·Web Speech 위에서 실제 app.js 를 돌린다(브라우저·의존성 없이).
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function buildDataJs() {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'genrank-smoke-'));
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/build.mjs')], { env: { ...process.env, GENRANK_DOCS_DIR: out }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return fs.readFileSync(path.join(out, 'assets/data.js'), 'utf8');
}

// 무엇이든 받아 주는 Web Audio 대역
function anyStub() {
  const fn = function () { return proxy; };
  const proxy = new Proxy(fn, {
    get(t, k) {
      if (k === 'value' || k === 'currentTime' || k === 'sampleRate') return k === 'sampleRate' ? 8000 : 0;
      if (k === 'state') return 'running';
      if (k === 'getChannelData') return () => new Float32Array(16000);
      if (k === Symbol.toPrimitive) return () => 0;
      return proxy;
    },
    set() { return true; },
    apply() { return proxy; },
    construct() { return proxy; },
  });
  return proxy;
}

function run(ms) { for (let t = 0; t < ms; t += 100) mock.timers.tick(100); }
function makeEnv() {
  const els = new Map();
  const el = (id) => {
    if (!els.has(id)) {
      const listeners = {};
      const attrs = {};
      els.set(id, {
        id, textContent: '', innerHTML: '', value: '', disabled: false, style: {}, dataset: {},
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return attrs[k] ?? null; },
        addEventListener(t, f) { (listeners[t] ||= []).push(f); },
        fire(t, e = {}) { (listeners[t] || []).forEach((f) => f({ preventDefault() {}, target: { closest: () => null }, ...e })); },
        setPointerCapture() {}, releasePointerCapture() {}, getBoundingClientRect: () => ({ left: 0, width: 100 }),
        appendChild() {}, click() {}, remove() {},
      });
    }
    return els.get(id);
  };
  const spoken = [];
  let cancels = 0;
  const g = {
    console, URLSearchParams, Date, Promise, JSON, Math,
    setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    document: {
      readyState: 'complete',
      getElementById: el,
      querySelectorAll: () => [],
      addEventListener() {},
      createElement: () => el('tmp-' + Math.random()),
      body: { getAttribute: (k) => (k === 'data-freq' ? '88.1' : 'fm-88-92'), appendChild() {} },
      activeElement: null,
    },
    location: { search: '', pathname: '/index.html', origin: 'https://example.github.io' },
    history: { replaceState() {} },
    localStorage: { _m: {}, getItem(k) { return this._m[k] ?? null; }, setItem(k, v) { this._m[k] = String(v); } },
    navigator: {},
    fetch: () => Promise.reject(new Error('offline')),
    AudioContext: function () { return anyStub(); },
    SpeechSynthesisUtterance: function (text) { this.text = text; },
    speechSynthesis: {
      getVoices: () => [{ name: 'Google 한국의', lang: 'ko-KR', localService: false }, { name: 'Yuna', lang: 'ko-KR' }],
      addEventListener() {},
      cancel() { cancels += 1; },
      speak(u) { spoken.push(u); setTimeout(() => u.onend && u.onend(), 500); },
    },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    Blob: function () {},
  };
  g.window = g;
  return { g, el, spoken, cancels: () => cancels };
}

test('소리 켜기 → 문장 단위 낭독 → 한 칸 옆 → 자동 이동까지 방송이 이어진다', () => {
  const dataJs = buildDataJs();
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: new Date('2026-12-29T10:00:00Z') });
  try {
    const env = makeEnv();
    const ctx = vm.createContext(env.g);
    vm.runInContext(dataJs, ctx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/shared.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8'), ctx);

    assert.equal(env.el('stationName').textContent, '컴포즈커피');
    assert.match(env.el('stationWeek').textContent, /2위 투썸보다 26\.4점 앞섬/);
    assert.match(env.el('voiceSelect').innerHTML, /Google 한국의/);

    env.el('soundToggle').fire('click');
    run(20000);
    const texts = env.spoken.map((u) => u.text);
    if (process.env.SHOW_SPEECH) console.log(texts.join('\n'), '\nCAPTION:', env.el('bcCaption').textContent);
    assert.ok(texts.length >= 4, `발화 ${texts.length}개`);
    assert.ok(texts.some((t) => t.includes('저녁 7시')), texts.join(' | '));          // 19:00 KST
    assert.ok(texts.some((t) => t.includes('컴포즈커피') && t.includes('1위')));
    assert.ok(texts.every((t) => !t.includes('GenRank') && !t.includes('MHz')), '읽기용 문장으로 바뀌어야 함');
    assert.ok(env.spoken.every((u) => u.voice && u.voice.name === 'Google 한국의'));

    env.spoken.length = 0;
    env.el('nextBtn').fire('click');
    assert.equal(env.el('stationName').textContent, '투썸');
    run(20000);
    assert.ok(env.spoken.some((u) => u.text.includes('투썸')), '한 칸 옆으로 옮기면 그 주파수 방송이 나와야 함');

    // 30초 주기 자동 이동 뒤에도 방송이 계속된다
    env.spoken.length = 0;
    run(30000);
    assert.equal(env.el('stationName').textContent, '메가커피');
    run(20000);
    assert.ok(env.spoken.some((u) => u.text.includes('메가커피')), '자동 이동 뒤에도 낭독이 이어져야 함');

    // 순위표는 이스케이프된 HTML
    assert.ok(!/<script/i.test(env.el('rankList').innerHTML));
  } finally {
    mock.timers.reset();
  }
});
