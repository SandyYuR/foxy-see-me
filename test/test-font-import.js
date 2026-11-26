/* 字体异步导入回归：node test/test-font-import.js（无需 DOM / 第三方依赖） */
'use strict';
const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sourcePath = path.join(__dirname, '..', 'js', 'font-preview.js');
const source = fs.readFileSync(sourcePath, 'utf8');
const FONT_VAR = '--kb-preview-font';

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function pendingFile(name) {
  const read = deferred();
  return { file: { name, arrayBuffer: () => read.promise }, ...read };
}
function bytes() { return new ArrayBuffer(8); }
function readyFile(name) { return { name, arrayBuffer: () => Promise.resolve(bytes()) }; }
function harness(options = {}) {
  const css = new Map(), fonts = new Set(), reads = [];
  let renders = 0, adds = 0, deletes = 0;
  const FE = { state: {}, renderPreviewOnly() { renders++; } };
  const context = {
    window: { FE }, Promise, Set, ArrayBuffer, DataView,
    document: {
      documentElement: { style: {
        setProperty(name, value) { css.set(name, value); },
        removeProperty(name) { css.delete(name); }
      } },
      fonts: {
        add(face) { adds++; fonts.add(face); },
        delete(face) { deletes++; fonts.delete(face); }
      }
    }
  };
  if (options.fontFace !== false) context.FontFace = class {
    constructor(family, buffer) { this.family = family; this.buffer = buffer; }
    load() { return Promise.resolve(this); }
  };
  if (options.fileReader) context.FileReader = class {
    readAsArrayBuffer(file) { this.file = file; reads.push(this); }
  };
  vm.runInNewContext(source, context, { filename: sourcePath });
  FE.layoutUsedChars = () => ['A'];
  return { FE, css, fonts, reads,
    get renders() { return renders; },
    get adds() { return adds; },
    get deletes() { return deletes; }
  };
}
function snapshot(h) {
  return { state: { ...h.FE.state }, css: [...h.css], fonts: [...h.fonts],
    renders: h.renders, adds: h.adds, deletes: h.deletes };
}
function assertStale(result) {
  assert.equal(result.ok, false);
  assert.equal(result.stale, true);
  assert.equal(result.message, '', '旧请求不给调用方过期成功或错误提示');
}
function assertReadFailure(result) {
  assert.equal(result.ok, false);
  assert.equal(result.stale, false);
  assert.match(result.message, /无法读取字体文件/);
  assert.match(result.message, /未更改当前预览字体/);
}

const tests = [
  ['正常导入保留中文文件名、注册和覆盖度回退', async () => {
    const h = harness();
    const result = await h.FE.importSymbolFontFile(readyFile('字体字符.otf'));
    assert.equal(result.ok, true);
    assert.equal(result.stale, false);
    assert.equal(result.registered, true);
    assert.equal(result.coverage, null, '无法解析 cmap 不阻断非空字体导入');
    assert.match(result.message, /无法解析/);
    assert.equal(h.FE.state.previewFontName, '字体字符.otf');
    assert.equal(h.FE.state.previewFontFamily, result.family);
    assert.match(result.family, /-font$/);
    assert.equal(h.css.get(FONT_VAR), '"' + result.family + '"');
    assert.equal(h.fonts.has(h.FE.state.previewFontFontFace), true);
    assert.equal(h.renders, 1);
  }],
  ['同名新字体先完成后，晚到旧读取不覆盖状态', async () => {
    const h = harness(), old = pendingFile('字体字符.otf'), fresh = pendingFile('字体字符.otf');
    const oldResult = h.FE.importSymbolFontFile(old.file);
    const freshResult = h.FE.importSymbolFontFile(fresh.file);
    const freshBytes = bytes();
    fresh.resolve(freshBytes);
    assert.equal((await freshResult).ok, true);
    assert.equal(h.FE.state.previewFontFontFace.buffer, freshBytes);
    const current = snapshot(h);
    old.resolve(bytes());
    assertStale(await oldResult);
    assert.deepEqual(snapshot(h), current);
  }],
  ['旧读取先完成也不能抢在较新请求之前改预览', async () => {
    const h = harness();
    await h.FE.importSymbolFontFile(readyFile('原字体.otf'));
    const current = snapshot(h), old = pendingFile('旧.otf'), fresh = pendingFile('新.otf');
    const oldResult = h.FE.importSymbolFontFile(old.file);
    const freshResult = h.FE.importSymbolFontFile(fresh.file);
    old.resolve(bytes());
    assertStale(await oldResult);
    assert.deepEqual(snapshot(h), current);
    fresh.resolve(bytes());
    assert.equal((await freshResult).ok, true);
    assert.equal(h.FE.state.previewFontName, '新.otf');
    assert.equal(h.fonts.size, 1);
    assert.equal(h.deletes, 1);
  }],
  ['清除会使尚未完成的读取失效', async () => {
    const h = harness();
    await h.FE.importSymbolFontFile(readyFile('原字体.otf'));
    const old = pendingFile('晚到.otf'), result = h.FE.importSymbolFontFile(old.file);
    h.FE.clearSymbolFont();
    assert.equal(h.FE.state.previewFontFamily, null);
    assert.equal(h.FE.state.previewFontName, null);
    assert.equal(h.FE.state.previewFontCoverage, null);
    assert.equal(h.FE.state.previewFontFontFace, null);
    assert.equal(h.css.has(FONT_VAR), false);
    assert.equal(h.fonts.size, 0);
    const cleared = snapshot(h);
    old.resolve(bytes());
    assertStale(await result);
    assert.deepEqual(snapshot(h), cleared);
  }],
  ['读取拒绝、异常、空内容和缺少来源都保留原字体', async () => {
    const h = harness();
    await h.FE.importSymbolFontFile(readyFile('保留.otf'));
    const current = snapshot(h);
    const failures = [
      { name: '拒绝.otf', arrayBuffer: () => Promise.reject(new Error('read failed')) },
      { name: '异常.otf', arrayBuffer() { throw new Error('read failed'); } },
      { name: '空.otf', arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) },
      { name: '缺失.otf' }
    ];
    for (const file of failures) {
      assertReadFailure(await h.FE.importSymbolFontFile(file));
      assert.deepEqual(snapshot(h), current);
    }
  }],
  ['新请求失败后也不会复活更早的读取', async () => {
    const h = harness();
    await h.FE.importSymbolFontFile(readyFile('保留.otf'));
    const current = snapshot(h), old = pendingFile('旧.otf'), fresh = pendingFile('新.otf');
    const oldResult = h.FE.importSymbolFontFile(old.file);
    const freshResult = h.FE.importSymbolFontFile(fresh.file);
    fresh.reject(new Error('read failed'));
    assertReadFailure(await freshResult);
    old.resolve(bytes());
    assertStale(await oldResult);
    assert.deepEqual(snapshot(h), current);
  }],
  ['FileReader 路径同样防旧读取并处理失败与中止', async () => {
    const h = harness({ fileReader: true });
    const oldResult = h.FE.importSymbolFontFile({ name: '旧.otf' });
    const freshResult = h.FE.importSymbolFontFile({ name: '新.otf' });
    h.reads[1].result = bytes(); h.reads[1].onload();
    assert.equal((await freshResult).ok, true);
    const current = snapshot(h);
    h.reads[0].result = bytes(); h.reads[0].onload();
    assertStale(await oldResult);
    assert.deepEqual(snapshot(h), current);
    for (const event of ['onerror', 'onabort']) {
      const failed = h.FE.importSymbolFontFile({ name: '失败.otf' });
      h.reads[h.reads.length - 1][event]();
      assertReadFailure(await failed);
      assert.deepEqual(snapshot(h), current);
    }
  }],
  ['没有 FontFace 时仍保留可理解的降级行为', async () => {
    const h = harness({ fontFace: false });
    const result = await h.FE.importSymbolFontFile(readyFile('字体.otf'));
    assert.equal(result.ok, true);
    assert.equal(result.stale, false);
    assert.equal(result.registered, false);
    assert.match(result.message, /无法预览此字体/);
    assert.equal(h.FE.state.previewFontFamily, result.family);
    assert.equal(h.css.get(FONT_VAR), '"' + result.family + '"');
  }]
];

(async function () {
  for (const [name, run] of tests) {
    await run();
    console.log('PASS ' + name);
  }
  console.log('字体导入回归：' + tests.length + ' 项通过');
})().catch(error => { console.error(error); process.exitCode = 1; });
