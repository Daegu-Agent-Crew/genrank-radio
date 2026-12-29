// node --test tests/  (의존성 0)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL('../src/shared.js', import.meta.url), 'utf8'), ctx);
const S = ctx.window.GRShared;

const st = (o) => ({ freqText: '88.1', freqSlug: '88-1', categoryShort: '카페', categoryName: '카페', rank: 1, name: '컴포즈커피', score: 196.2, url: 'https://www.genrank.com/ko-kr/e/x', prevRank: 1, ...o });

test('esc 는 HTML 특수문자를 모두 바꾼다', () => {
  assert.equal(S.esc('<img src=x onerror="a">&\''), '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;');
  assert.equal(S.esc(null), '');
});

test('safeUrl 은 https 만 통과시킨다', () => {
  assert.equal(S.safeUrl('https://www.genrank.com/ko-kr/e/a'), 'https://www.genrank.com/ko-kr/e/a');
  assert.equal(S.safeUrl('javascript:alert(1)'), '#');
  assert.equal(S.safeUrl('http://example.com'), '#');
  assert.equal(S.safeUrl('https://a.com/"onmouseover=1'), '#');
  assert.equal(S.safeUrl(undefined), '#');
});

test('jsonForScript 는 </script> 를 끊는다', () => {
  const out = S.jsonForScript({ name: '</script><script>alert(1)</script>' });
  assert.ok(!out.includes('</script'));
  assert.equal(JSON.parse(out).name, '</script><script>alert(1)</script>');
});

test('알람은 브라우저 시간대와 상관없이 한국 시간 아침 7시', () => {
  // 2026-12-29 23:00 KST → 다음 날 07:00 KST = 2026-12-29T22:00Z
  const now = new Date('2026-12-29T14:00:00Z');
  const ics = S.buildIcs({ st: st(), week: '2026-53', link: 'https://example.github.io/?fm=88.1', now });
  assert.match(ics, /DTSTART:20261229T220000Z/);
  assert.match(ics, /DTEND:20261229T221000Z/);
  // 06:00 KST 에 받으면 같은 날 07:00 KST
  const early = S.buildIcs({ st: st(), week: '2026-53', link: 'https://e/', now: new Date('2026-12-29T21:00:00Z') });
  assert.match(early, /DTSTART:20261229T220000Z/);
  assert.match(ics, /UID:genrank-radio-88-1-20261230@/);
});

test('.ics 줄은 75바이트로 접히고 쉼표·세미콜론은 이스케이프된다', () => {
  const ics = S.buildIcs({ st: st({ name: '아주, 아주; 긴 이름의 브랜드 '.repeat(4) }), week: '2026-53', link: 'https://e/', now: new Date('2026-12-29T14:00:00Z') });
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75, line);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.match(unfolded, /SUMMARY:.*아주\\, 아주\\; /);
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});

test('조사는 받침에 맞춘다', () => {
  assert.equal(S.josa('컴포즈커피', '이', '가'), '컴포즈커피가');
  assert.equal(S.josa('덕구온천', '이', '가'), '덕구온천이');
  assert.equal(S.josa('투썸', '과', '와'), '투썸과');
  assert.equal(S.josa('메가커피', '과', '와'), '메가커피와');
});

test('이번 주 한 줄: 점수 차와 순위 변동', () => {
  const cat = [st({ rank: 1, name: '컴포즈커피', score: 196.2 }), st({ rank: 2, name: '투썸', score: 169.8, prevRank: 4 }), st({ rank: 3, name: '메가커피', score: 145.1, prevRank: 2 })];
  assert.equal(S.weekLine(cat[0], cat), '카페 1위 · 2위 투썸보다 26.4점 앞섬 · 지난주와 같은 자리');
  assert.equal(S.weekLine(cat[1], cat), '카페 2위 · 1위 컴포즈커피와 26.4점 차 · 지난주보다 두 계단 올라옴');
  assert.equal(S.weekLine(cat[2], cat), '카페 3위 · 2위 투썸과 24.7점 차 · 1위와는 51.1점 차 · 지난주보다 한 계단 내려감');
});

test('sayify: 읽기 좋은 문장으로', () => {
  assert.equal(S.sayify('지금 서울 체감 -5.0℃ · 맑음'), '지금 서울 체감 영하 5도, 맑음');
  assert.equal(S.sayify('88.1 MHz · GenRank 점수 196.2'), '88.1 메가헤르츠, 젠랭크 점수 196.2');
  assert.equal(S.sayify('「AI 1위」 — 한 칸 옆'), '에이아이 1위, 한 칸 옆');
});

test('splitSentences: 소수점은 자르지 않는다', () => {
  assert.deepEqual([...S.splitSentences('카페 1위, 컴포즈커피. 2위보다 26.4점 앞서요. 다음은 88.3.')], ['카페 1위, 컴포즈커피.', '2위보다 26.4점 앞서요.', '다음은 88.3.']);
});

test('pickKoVoice: 자연스러운 한국어 음성을 먼저', () => {
  const voices = [
    { name: 'Samantha', lang: 'en-US' },
    { name: 'Yuna', lang: 'ko-KR', localService: true },
    { name: 'Microsoft SunHi Online (Natural) - Korean (Korea)', lang: 'ko-KR', localService: false },
    { name: 'Google 한국의', lang: 'ko-KR', localService: false },
  ];
  assert.equal(S.pickKoVoice(voices).name, 'Microsoft SunHi Online (Natural) - Korean (Korea)');
  assert.equal(S.pickKoVoice([{ name: 'Alex', lang: 'en-US' }]), null);
});
