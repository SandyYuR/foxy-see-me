'use strict';
const assert = require('assert/strict');
const fs = require('fs'), path = require('path');
const {run} = require('./browser-harness');
run(async ({send, ev, sleep, errors}) => {
  let checks = 0;
  async function check(expression, expected, message) {
    assert.deepEqual(await ev(expression), expected, message); checks++;
  }
  async function press(key, code, virtual) {
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', {type, key, code, windowsVirtualKeyCode: virtual,
      ...(key === 'Enter' && type === 'keyDown' ? {text:'\r'} : {})});
  }
  const selected = `(() => {
    const tabs = [...document.querySelectorAll('.tabs [role=tab]')];
    return [FE.state.activeTab, document.activeElement.id, tabs.filter(tab => tab.tabIndex === 0).map(tab => tab.id),
      tabs.filter(tab => tab.getAttribute('aria-selected') === 'true').map(tab => tab.id),
      [...document.querySelectorAll('.tabpanel.active')].map(panel => panel.id)];
  })()`;
  function tabState(name) { return ['tab-' + name, 'nav-' + name, ['nav-' + name], ['nav-' + name], ['tab-' + name]]; }
  await check(`Array.from(document.querySelectorAll('.tabs [role=tab]'), tab => document.getElementById(tab.getAttribute('aria-controls')).getAttribute('aria-labelledby') === tab.id)`, Array(7).fill(true), 'Tabs and panels reference each other');
  await ev(`document.getElementById('nav-layout').focus()`);
  await press('ArrowLeft', 'ArrowLeft', 37);
  await check(selected, tabState('symbols'), 'Left wraps to last tab');
  await press('ArrowRight', 'ArrowRight', 39);
  await check(selected, tabState('layout'), 'Right wraps to first tab');
  await press('End', 'End', 35);
  await check(selected, tabState('symbols'), 'End selects last tab');
  await press('Home', 'Home', 36);
  await check(selected, tabState('layout'), 'Home selects first tab');
  await check(`getComputedStyle(document.activeElement).outlineStyle`, 'solid', 'Keyboard focus is visible');
  const focusKey = await ev(`(() => {const key = document.querySelector('#preview-kb button.kb-key'); key.focus(); return key.id;})()`);
  await press(' ', 'Space', 32);
  await check(`document.activeElement.id`, 'key-inspector-title', 'Native Space opens the inspector');
  await press('Escape', 'Escape', 27);
  await check(`document.activeElement.id`, focusKey, 'Escape restores focus on the replacement preview key');
  await press('Enter', 'Enter', 13);
  await check(`document.activeElement.id`, 'key-inspector-title', 'Native Enter opens the inspector');
  await ev(`(() => { const label=document.querySelector('#key-inspector [aria-label="按键标签"]'); label.value='draft-only'; label.dispatchEvent(new Event('input',{bubbles:true})); document.getElementById('nav-layout').focus(); })()`);
  await press('ArrowRight', 'ArrowRight', 39);
  await check(`FE.state.activeTab === 'tab-layout' && !!document.querySelector('dialog[open]')`, true, 'Dirty editor asks before navigation');
  await press('Escape', 'Escape', 27);
  await sleep(50);
  await check(selected, tabState('layout'), 'Cancelled switch leaves selection and focus on the original tab');
  await check(`FE.state.editSession.draft.label`, 'draft-only', 'Cancelled switch retains the draft');
  await press('ArrowRight', 'ArrowRight', 39);
  await ev(`Array.from(document.querySelectorAll('dialog[open] button')).find(button=>button.textContent==='放弃并继续').click()`);
  await check(selected, tabState('keys'), 'Confirmed switch moves focus to the requested tab');
  await check(`FE.state.editorController === null`, true, 'Confirmed discard closes the inspector');
  await check(`(() => {
    const original = {type:'app',command:'js.llm_assistant'};
    const editor = FE.buildActionEditor(original); document.body.appendChild(editor.el);
    const input = editor.el.querySelector('.action-plugin-input'), before = editor.getValue();
    input.value = 'js.bilibili_translate'; input.dispatchEvent(new Event('change',{bubbles:true}));
    const after = editor.getValue(), select = editor.el.querySelector('.action-command-select');
    select.value='clipboard_category'; select.dispatchEvent(new Event('change',{bubbles:true}));
    const arg = editor.el.querySelector('input[aria-label="命令参数"]'); arg.value='PINNED';
    const choices = arg.list.options.length, final=editor.getValue(); editor.el.remove(); return [before.command,after.command,choices,final];
  })()`, ['js.llm_assistant','js.bilibili_translate',6,{type:'app',command:'clipboard_category',argument:'PINNED'}], 'Native selects and custom command preserve the displayed values');
  await check(`(() => {
    const serialize=()=>FE.serializeProfile(FE.state.profile,FE.state.includeType), before=serialize(), target = {s:0,r:0,k:0};
    FE.activateTab('tab-layout'); FE.openKeyInspector({mode:'placement', location:target});
    const select=document.querySelector('#key-inspector .sound-effect-select'); select.value='DELETE'; select.dispatchEvent(new Event('change',{bubbles:true}));
    const staged=serialize()===before && FE.state.editSession.draft.soundEffect==='DELETE';
    document.querySelector('#key-inspector .inspector-actions .primary').click();
    const text=serialize(), json=JSON.parse(text), section=json.layouts.default.sections[0];
    const placed=(Array.isArray(section.rows[0])?section.rows[0]:section.rows[0].keys)[0];
    return [staged,placed.soundEffect,FE.applyProfileText(text),FE.validateProfile(FE.state.profile).errors.length];
  })()`, [true,'DELETE',true,0], 'Key sound applies, exports, and reloads on the real page');
  const vector = fs.readFileSync(path.join(__dirname,'../test/fixtures/ic_tool_theme.xml'),'utf8');
  await check(`(() => {
    const raw = 'xml:' + ${JSON.stringify(vector)}, profile = {type:'foxy.keyboard-layout',icons:{palette:raw},
      layouts:{default:{sections:[{type:'rows',rows:[[{ref:'rime.a',icon:'palette'}]]}]}}};
    FE.applyProfileText(JSON.stringify(profile));
    FE.state.toolbarIcons={settings:{icon:raw}}; FE.renderAll();
    const key=document.querySelector('#preview-kb .kb-key svg'), bar=document.querySelector('#preview-toolbar [data-toolbar-btn="settings"] svg');
    function vectorInfo(svg){if(!svg)return null;const path=svg.querySelector('path'),box=path.getBBox();return [svg.getAttribute('viewBox'),box.width,box.height,path.getAttribute('fill')];}
    const saved=JSON.parse(FE.serializeProfile(FE.state.profile,true));
    return [vectorInfo(key),vectorInfo(bar),saved.icons.palette===raw,FE.validateProfile(profile).errors.length];
  })()`, [['0 0 24 24',20,20,'currentColor'],['0 0 24 24',20,20,'currentColor'],true,0], 'APK palette vector draws the native paintable path in both surfaces and exports the original XML');
  await check(`(() => {
    const head='<vector xmlns:android="http://schemas.android.com/apk/res/android" android:viewportWidth="10" android:viewportHeight="10">',
      body='<group android:translateX="2"><clip-path android:pathData="M0 0H8V8Z"/><path android:pathData="M0 0H8V8Z" android:fillColor="#80ff0000" android:fillType="evenOdd"/></group>';
    const made=FE.iconMarkupFromPayload(head+body+'</vector>'), host=document.createElement('div');host.innerHTML=made;
    const draw=host.querySelector('g[clip-path] path'), unsupported=head+'<path android:fillColor="@color/device" android:pathData="M0 0H8V8Z"/></vector>';
    const rejected=FE.iconMarkupFromPayload(unsupported)===null && FE.iconMarkupFromPayload(head+'<bitmap/></vector>')===null;
    const profile={type:'foxy.keyboard-layout',icons:{native:'xml:'+unsupported},layouts:{default:{sections:[{type:'rows',rows:[[{ref:'rime.b',icon:'native'}]]}]}}};
    FE.applyProfileText(JSON.stringify(profile)); const key=document.querySelector('#preview-kb button.kb-key');
    return [!!host.querySelector('clipPath path'),host.querySelector('g').getAttribute('transform').includes('translate(2 0)'),draw.getAttribute('fill-rule'),Math.round(Number(draw.getAttribute('fill-opacity'))*255),rejected,key.querySelector('svg')===null,key.querySelector('.kb-label').textContent,FE.state.validation.errors.length];
  })()`, [true,true,'evenodd',128,true,true,'b',0], 'Clips, group transforms and Android alpha are static; unresolved resources fall back to text without rejecting the profile');
  assert.deepEqual(errors, []);
  console.log((checks + 1) + ' action and keyboard navigation browser checks passed.');
}).catch(error => { console.error(error); process.exitCode = 1; });
