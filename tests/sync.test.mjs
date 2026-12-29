import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeBrands, previousWeek, asciiSlug } from '../scripts/sync-genrank.mjs';

const seed = JSON.parse(fs.readFileSync(new URL('../data/genrank-seed.json', import.meta.url), 'utf8'));
const cafe = seed.categories.find((c) => c.id === 'cafe');

test('한글 이름은 시드의 slug·위키·링크를 이어받는다', () => {
  const out = normalizeBrands({ brands: [{ name: '컴포즈커피', rank: 1, score: 200 }, { name: '투썸', rank: 2, score: 170 }] }, cafe);
  assert.equal(out[0].slug, 'compose-coffee');
  assert.equal(out[0].wiki, '컴포즈커피');
  assert.equal(out[0].url, cafe.brands[0].url);
  assert.equal(out[1].slug, 'twosome');
});

test('동순위·빈 순위·7개 이상이 와도 1..6 으로 다시 매긴다', () => {
  const rows = [
    { name: 'A', rank: 3, score: 50 }, { name: 'B', rank: 1, score: 90 }, { name: 'C', rank: 1, score: 95 },
    { name: 'D', rank: 9, score: 10 }, { name: 'E', rank: 7, score: 20 }, { name: 'F', rank: 8, score: 15 }, { name: 'G', rank: 12, score: 5 },
  ];
  const out = normalizeBrands(rows, { id: 'test', brands: [] });
  assert.deepEqual(out.map((b) => b.rank), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(out.map((b) => b.name), ['C', 'B', 'A', 'E', 'F', 'D']);
  assert.equal(new Set(out.map((b) => b.slug)).size, 6);
});

test('새 한글 브랜드는 카테고리-순위 slug, https 가 아닌 링크는 버린다', () => {
  const out = normalizeBrands([{ name: '새로운 카페', score: 1, url: 'javascript:alert(1)' }], { id: 'cafe', brands: [] });
  assert.equal(out[0].slug, 'cafe-1');
  assert.match(out[0].url, /^https:\/\/www\.genrank\.com\/ko-kr\/e\/%EC%83%88%EB%A1%9C%EC%9A%B4-/);
});

test('지난주 순위: API 값 > 바로 지난주 데이터 > 같은 주 데이터 > null', () => {
  assert.equal(normalizeBrands([{ name: '투썸', rank: 1, prev_rank: 5 }], cafe)[0].prevRank, 5);
  assert.equal(normalizeBrands([{ name: '투썸', rank: 1 }], cafe, { baseIsLastWeek: true })[0].prevRank, 2);
  assert.equal(normalizeBrands([{ name: '투썸', rank: 1 }], cafe, { sameWeek: true })[0].prevRank, 2);
  assert.equal(normalizeBrands([{ name: '투썸', rank: 1 }], cafe)[0].prevRank, null);
});

test('문자열 배열 응답도 받는다', () => {
  const out = normalizeBrands({ items: ['컴포즈커피', '투썸'] }, cafe);
  assert.deepEqual(out.map((b) => [b.rank, b.slug]), [[1, 'compose-coffee'], [2, 'twosome']]);
});

test('previousWeek', () => {
  assert.equal(previousWeek('2026-53'), '2026-52');
  assert.equal(previousWeek('2027-01'), '2026-53');
  assert.equal(previousWeek('2026-01'), '2025-52');
  assert.equal(previousWeek('nope'), null);
  assert.equal(asciiSlug('Miles Davis!'), 'miles-davis');
});
