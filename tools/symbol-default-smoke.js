'use strict';
const assert = require('node:assert/strict');
require('./browser-harness').run(async ({ev, send, sleep, ready, errors}) => {
  const check = async (expression, message) => {assert.ok(await ev(expression),message);console.log('✓ ' + message);};
  await check(`!Object.keys(FE.state.symbolProfiles||{}).length && !document.getElementById('sym-list').children.length`, '布局首次打开不加载或绘制三个符号文件');
  await ev(`window.showSymbols=kind=>{const input=document.getElementById('sym-kind');input.value=kind;input.dispatchEvent(new Event('change'));};FE.activateTab('tab-symbols')`);
  for (const [kind, file, groups] of [['symbols','新版内置符号.json',62],['emoji','新版内置表情.json',10],['kaomoji','新版内置颜文字.json',19]]) {
    if (kind !== 'symbols') await ev(`showSymbols('${kind}')`);
    await check(`FE.symbolPreviewData().kind==='${kind}' && FE.symbolPreviewData().groups.length===${groups} && FE.stableJson(FE.state.symbolProfiles.${kind})===FE.stableJson(JSON.parse(FE.EXAMPLE_FILES['${file}'])) && document.querySelector('#preview-kb .sym-fit-label')`, `${kind} 首次显示完整的 ${groups} 组 APK 数据`);
    if (kind === 'symbols') await check(`Object.keys(FE.state.symbolProfiles).length===1`, '未访问的 Emoji、颜文字不随符号页初始化');
  }
  await ev(`FE.loadSymbolProfileText('{"type":"foxy.emoji","multiLine":true,"groups":[]}', 'emoji', '空表情.json');const json=document.getElementById('sym-json');json.value='{未应用';json.dispatchEvent(new Event('input'));FE.activateTab('tab-layout');FE.applyProfileText(FE.DEFAULT_PROFILE_TEXT);FE.activateTab('tab-symbols');FE.autosaveDraft()`);
  await check(`FE.state.symbolProfiles.emoji.groups.length===0 && FE.state.symbolProfiles.emoji.multiLine===true && FE.readSymbolJsonDraft('emoji')==='{未应用'`, '显式空目录及其未应用草稿不会在换布局/切页时被内置数据覆盖');
  await send('Page.reload');await sleep(400);await ready();
  await check(`FE.state.symbolKind==='emoji' && FE.state.symbolFileNames.emoji==='空表情.json' && FE.symbolPreviewData().groups.length===0 && FE.readSymbolJsonDraft('emoji')==='{未应用'`, '刷新保留空目录、文件名和未应用草稿');
  await ev(`const key=FE.DRAFT_STORAGE_KEY,draft=JSON.parse(localStorage.getItem(key));delete draft.symbolProfiles;delete draft.symbolFileNames;draft.symbolProfile={multiLine:false,groups:[]};draft.symbolFileName='旧版空符号.json';draft.symbolKind='symbols';draft.workspace.symbolKind='symbols';draft.workspace.activeTab='tab-symbols';draft.workspace.auxiliaryJson={};FE.state.cacheRestoring=true;localStorage.setItem(key,JSON.stringify(draft))`);
  await send('Page.reload');await sleep(400);await ready();
  await check(`FE.symbolPreviewData().kind==='symbols' && FE.symbolPreviewData().groups.length===0 && FE.state.symbolFileNames.symbols==='旧版空符号.json'`, '旧版单槽空文件也不补写内置分组');
  assert.deepEqual(errors,[]);
}).catch(error=>{console.error(error);process.exitCode=1;});
