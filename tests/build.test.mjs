// 빌드 산출물 점검: 임시 폴더에 따로 빌드해서 docs/ 를 건드리지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD = path.join(ROOT, 'scripts/build.mjs');
const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/genrank-seed.json'), 'utf8'));

function build(data) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'genrank-build-'));
  const dataFile = path.join(dir, 'data.json');
  fs.writeFileSync(dataFile, JSON.stringify(data));
  const out = path.join(dir, 'docs');
  const r = spawnSync(process.execPath, [BUILD], { env: { ...process.env, GENRANK_DOCS_DIR: out, GENRANK_DATA_FILE: dataFile }, encoding: 'utf8' });
  return { ...r, out };
}
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

test('시드로 76장이 만들어지고 주파수·og 이미지·sitemap 이 맞다', () => {
  const r = build(seed);
  assert.equal(r.status, 0, r.stderr);
  const html = walk(r.out).filter((f) => f.endsWith('.html'));
  assert.equal(html.length, 76);
  const sitemap = fs.readFileSync(path.join(r.out, 'sitemap.xml'), 'utf8');
  assert.equal((sitemap.match(/<url>/g) || []).length, 75);
  for (const f of html) {
    const t = fs.readFileSync(f, 'utf8');
    const og = /property="og:image" content="https:\/\/daegu-agent-crew\.github\.io\/genrank-radio\/([^"]+)"/.exec(t);
    assert.ok(og, `og:image 없음: ${f}`);
    assert.ok(fs.existsSync(path.join(ROOT, 'docs', og[1])), `og 파일 없음: ${og[1]}`);
    assert.ok(!/href="javascript:/i.test(t));
    for (const m of t.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
  }
  assert.ok(fs.existsSync(path.join(r.out, 'assets/shared.js')));
});

test('이름에 HTML 을 넣어도 이스케이프된다', () => {
  const data = structuredClone(seed);
  data.categories[0].brands[0].name = '<img src=x onerror=alert(1)></script>';
  const r = build(data);
  assert.equal(r.status, 0, r.stderr);
  const t = fs.readFileSync(path.join(r.out, 'index.html'), 'utf8');
  assert.ok(!t.includes('<img src=x onerror'));
  assert.ok(t.includes('&lt;img src=x onerror=alert(1)&gt;'));
});

test('https 가 아닌 링크·겹치는 순위는 빌드를 멈춘다', () => {
  const bad = structuredClone(seed);
  bad.categories[0].brands[0].url = 'javascript:alert(1)';
  const r1 = build(bad);
  assert.notEqual(r1.status, 0);
  assert.match(r1.stderr, /https/);

  const dup = structuredClone(seed);
  dup.categories[0].brands[1].rank = 1;
  const r2 = build(dup);
  assert.notEqual(r2.status, 0);
  assert.match(r2.stderr, /순위/);
});
