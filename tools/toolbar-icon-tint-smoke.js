'use strict';
const assert = require('node:assert/strict');
const { run } = require('./browser-harness');

run(async ({ev, errors}) => {
  const data = await ev(`(() => {
    const paths = '<path d="M1 1H8V8Z"/><path fill="none" stroke="currentColor" d="M1 12H12"/>';
    const plain = '<svg viewBox="0 0 24 24">' + paths + '</svg>';
    const mixed = '<svg viewBox="0 0 24 24">' + paths + '<path fill="#e35d25" d="M13 13H20V20Z"/></svg>';
    const doc = {type:'foxy.toolbar', toolbars:{main:['size','deploy']}, buttons:{size:{icon:plain,activeIcon:plain},deploy:{icon:mixed}}};
    FE.activateTab('tab-toolbar');
    FE.loadThemeProfileText(JSON.stringify({type:'foxy.keyboard-theme',name:'night',dark:{toolTextColor:'#FFD2D8E6',accentColor:'#FF5599DD'}}));
    const theme = document.getElementById('pt-theme'); theme.value='dark'; theme.dispatchEvent(new Event('change'));
    FE.importToolbarText(JSON.stringify(doc),'test.json');
    const chip = id => document.querySelector('#preview-toolbar [data-toolbar-btn="' + id + '"] .kbt-icon');
    const samples = id => document.querySelectorAll('#tb-main [data-tb-id="' + id + '"] .icon-list-preview');
    function paint(element) { return Array.from(element.querySelectorAll('path'), path => [getComputedStyle(path).fill, getComputedStyle(path).stroke]); }
    const normal = paint(chip('size')), normalSample = paint(samples('size')[0]), activeSample = paint(samples('size')[1]);
    const colorIcon = paint(chip('deploy')), colorSample = paint(samples('deploy')[0]);
    const toggle = document.querySelector('[data-tb-active="size"]'); toggle.checked=true; toggle.dispatchEvent(new Event('change'));
    return {normal,normalSample,activeSample,colorIcon,colorSample,active:paint(chip('size')),unchanged:JSON.stringify(JSON.parse(FE.exportToolbarText())) === JSON.stringify(doc)};
  })()`);
  const normal = 'rgb(210, 216, 230)', active = 'rgb(85, 153, 221)';
  const monochrome = color => [[color,'none'],['none',color]];
  assert.deepEqual(data.normal, monochrome(normal));
  assert.deepEqual(data.normalSample, monochrome(normal));
  assert.deepEqual(data.active, monochrome(active));
  assert.deepEqual(data.activeSample, monochrome(active));
  for (const values of [data.colorIcon,data.colorSample]) {
    assert.deepEqual(values.map(paint => paint[0]), ['rgb(0, 0, 0)','none','rgb(227, 93, 37)']);
  }
  assert.equal(data.unchanged, true);
  assert.deepEqual(errors, []);
  console.log('Toolbar SVG paints and source round trip verified in the browser.');
}).catch(error => { console.error(error); process.exitCode=1; });
