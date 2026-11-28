'use strict';
const assert = require('node:assert/strict');
const {run} = require('./browser-harness');

run(async ({ev, send, ready, sleep, errors}) => {
  const check = async (expression, label) => { assert.ok(await ev(expression), label); console.log('✓ ' + label); };
  await send('Emulation.setDeviceMetricsOverride', {width:1280, height:900, deviceScaleFactor:1, mobile:false});
  await ev(`window.byId = id => document.getElementById(id);
    window.area = () => document.querySelector('#preview-kb .kb-key-area');
    window.rows = () => [...area().querySelectorAll('.kb-row')];
    window.key = index => rows()[0].querySelectorAll('.kb-key')[index];
    window.box = element => element.getBoundingClientRect();
    window.closeTo = (actual, expected) => Math.abs(actual - expected) < 1;
    byId('preview-kb').style.width = '360px';
    FE.applyProfileText(JSON.stringify({keys:{tall:{ref:'rime.a',height:2}}, layouts:{default:{
      override:{keyboardHeightPercent:.5,keyboardHeightPercentLandscape:.4,sidePaddingDp:20,sidePaddingLandscapeDp:0,bottomPaddingDp:6,bottomPaddingLandscapeDp:8},
      sections:[{type:'rows',rows:[{width:.75,height:1,keys:[{ref:'tall',longPress:{ref:'rime.b',label:'B'}},
        {ref:'rime.1',swipe:{up:{ref:'rime.2'}}}, {ref:'foxy.Shift',icon:'shift',colors:{states:{modifierActive:{text:'#123456'},modifierLocked:{text:'#654321'}}}},
        {ref:'rime.Return',icon:'RETURN'}]}, {height:1,keys:[{ref:'rime.b',statusLabel:'switch:ascii_mode'},
        {ref:'rime.c',statusLabel:{source:'missing'}}, {ref:'rime.d',statusLabel:'schema_name'}]}]},
        {type:'grid',columns:2,rows:2,rowHeights:[1,2],keys:[{column:0,row:0,ref:'rime.q'},
          {column:0,row:1,ref:'rime.w'}, {column:1,row:0,rowSpan:2,ref:'rime.e'}]}],
      split:{override:{keyboardHeightPercent:.25,sidePaddingDp:3,bottomPaddingDp:0},sections:[{type:'rows',rows:[[{ref:'rime.z'}]]}]}}}}));`);
  await check(`FE.state.compiled.totalUnits === 6 && closeTo(box(area()).height,406) && closeTo(box(rows()[0]).width,240) && closeTo(box(rows()[0]).height,400/3)`, '竖屏高度和内边距独立于权重总数；百分比行宽居中');
  await check(`closeTo(box(key(0)).height,box(key(1)).height) && closeTo(box(rows()[0]).height,2*box(rows()[1]).height)`, '继承高度决定整行高度，同一行所有键仍然等高');
  await check(`(() => {const cells = area().querySelectorAll('.kb-grid .kb-key');return closeTo(box(cells[0]).height,400/6-8) && closeTo(box(cells[1]).height,400/3-8) && closeTo(box(cells[2]).height,200-8);})()`, '不等高网格及合并格先分轨道，再扣每键内缩');
  await check(`key(3).querySelector('svg') && !FE.state.validation.warnings.some(warning=>warning.includes('RETURN')) && closeTo(box(key(3).querySelector('.kb-icon-wrap')).width,Math.floor(.56*Math.min(box(key(3)).width,box(key(3)).height)))`, 'return 别名校验通过，原生图标按实际键面短边的 56% 显示');
  await ev(`byId('pt-main-label').value='70';byId('pt-main-label').dispatchEvent(new Event('input'));`);
  await check(`key(1).querySelector('.kb-label').style.maxHeight==='70%' && key(1).querySelector('.kb-hint-up').style.maxHeight==='15%' && closeTo(box(key(3).querySelector('.kb-icon-wrap')).width,Math.floor(.7*Math.min(box(key(3)).width,box(key(3)).height)))`, '调整主标签比例同时改变图标及提示带，不改变布局文件');
  await ev(`byId('pt-stroke').click();`);
  await check(`getComputedStyle(key(0)).borderLeftStyle==='solid' && getComputedStyle(key(0)).borderLeftWidth==='1px'`, '真实按钮的重置样式不盖掉主题描边');
  await ev(`byId('pt-stroke').click();`);
  await check(`byId('pt-height').disabled && byId('pt-height-val').textContent.includes('50%') && !area().querySelector('.kb-badge-lp')`, '布局高度覆盖全局滑杆，默认不画编辑角标');
  await ev(`byId('pt-annotations').click(); byId('pt-shift').click();`);
  await check(`area().querySelector('.kb-badge-lp') && key(1).querySelector('.kb-label').textContent === '!' && key(1).querySelector('.kb-hint-up').textContent === '@'`, '可选长按角标，Shift 对数字主标签、滑动标签使用相同键码映射');
  await check(`key(2).querySelectorAll('svg path').length===1 && getComputedStyle(key(2)).color==='rgb(18, 52, 86)'`, '一次性 Shift 使用普通图标和 modifierActive 色');
  await ev(`byId('pt-lock-shift').click();`);
  await check(`key(2).querySelectorAll('svg path').length===2 && getComputedStyle(key(2)).color==='rgb(101, 67, 33)'`, '锁定 Shift 换带底线的图标和 modifierLocked 色');
  await ev(`byId('pt-shift').click(); byId('pt-ascii').click();`);
  await check(`!byId('pt-lock-shift').checked && [...rows()[1].querySelectorAll('.kb-label')].map(node=>node.textContent).join('|')==='西文|c|袖珍简化字拼音'`, '切换状态源与无效源回退，不将所有状态标签替换成同一个示例');
  await ev(`byId('pt-landscape').click();`);
  await check(`closeTo(box(area()).height,328) && getComputedStyle(area()).paddingLeft==='0px' && byId('pt-height-val').textContent.includes('40%')`, '横屏 40% 使用同一展示画布，显式零侧距与横屏底距仍生效');
  await ev(`byId('pt-split').click();`);
  await check(`FE.state.compiled.split && closeTo(box(area()).height,200) && getComputedStyle(area()).paddingLeft==='3px' && byId('pt-height-val').textContent.includes('25%')`, '分体片段自己的高度、侧距与显式零底距仍优先');
  await ev(`byId('pt-split').click(); FE.autosaveDraft();`);
  await send('Page.reload'); await sleep(400); await ready();
  await check(`document.getElementById('pt-annotations').checked && document.querySelector('.kb-key-area .kb-badge-lp') && document.getElementById('pt-main-label').value==='70' && document.getElementById('pt-height').disabled && document.getElementById('pt-height').value==='50' && !JSON.stringify(FE.state.profile).includes('previewAnnotations')`, '预览设置随工作区恢复；覆盖值不被滑杆或刷新改写');

  const viewport = width => send('Emulation.setDeviceMetricsOverride', {width, height:900, deviceScaleFactor:1, mobile:false});
  const click = id => ev(`document.getElementById(${JSON.stringify(id)}).click()`);
  const measure = () => ev(`(() => {
    const host=document.getElementById('preview-kb'), area=host.querySelector('.kb-key-area');
    const size=node=>{const box=node.getBoundingClientRect();return [box.width,box.height];};
    return {frame:{canvas:size(host),keys:size(area),scale:FE.state.portraitW},split:FE.state.compiled.split,
      controls:[document.getElementById('pt-landscape').checked,document.getElementById('pt-split').checked],
      spacers:area.querySelectorAll('.kb-spacer').length};
  })()`);
  const waitForScale = async expression => {
    for (let attempt=0;attempt<50;attempt++) {
      if (await ev(expression)) return;
      await sleep(50);
    }
    assert.fail('调整窗口后预览未取得当前常规宽度');
  };
  await viewport(1440);
  await ev(`FE.applyProfileText(FE.DEFAULT_PROFILE_TEXT);`);
  const original = await ev(`JSON.stringify(FE.state.profile)`);
  const desktop = await measure();
  await click('pt-landscape');
  const landscape = await measure();
  await click('pt-split');
  const split = await measure();
  assert.ok(landscape.frame.canvas[0] > desktop.frame.canvas[0]);
  assert.deepEqual(landscape.frame, split.frame);
  assert.deepEqual(landscape.controls,[true,false]); assert.deepEqual(split.controls,[false,true]);
  assert.ok(!landscape.split && split.split && split.spacers > landscape.spacers);
  console.log('✓ 桌面横屏与分体的键区和整块键盘等宽等高，且只有分体渲染 split 片段');
  await viewport(390);
  await waitForScale(`FE.state.portraitW===document.getElementById('preview-kb').clientWidth && FE.state.portraitW<390`);
  const mobileSplit = await measure();
  assert.ok(mobileSplit.frame.keys[1] < split.frame.keys[1]);
  await send('Page.reload'); await sleep(400); await ready();
  assert.deepEqual(await measure(), mobileSplit);
  await click('pt-landscape');
  const mobileLandscape = await measure();
  assert.deepEqual(mobileLandscape.frame, mobileSplit.frame);
  assert.ok(!mobileLandscape.split && mobileLandscape.spacers===landscape.spacers);
  console.log('✓ 分体中缩小视口并刷新，尺寸和勾选均恢复；切横屏同尺寸但使用常规片段');
  await viewport(1440);
  await waitForScale(`FE.state.portraitW===${desktop.frame.scale}`);
  assert.deepEqual(await measure(), landscape);
  await send('Page.reload'); await sleep(400); await ready();
  assert.deepEqual(await measure(), landscape);
  await click('pt-landscape');
  assert.deepEqual(await measure(), desktop);
  assert.equal(await ev('JSON.stringify(FE.state.profile)'), original);
  console.log('✓ 横屏中放大视口并刷新后不再沿用手机尺度，可取消横屏回到常规且不改布局文件');
  const setPercent = (id, event) => ev(`(() => {const input=document.getElementById(${JSON.stringify(id)});input.value='40';input.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));})()`);
  await setPercent('pt-height', 'input');
  await click('pt-landscape');
  const global40 = await measure();
  await setPercent('ls-height-p', 'change');
  await setPercent('ls-height-landscape', 'change');
  await check(`document.getElementById('pt-height').disabled && FE.state.profile.layouts.default.override.keyboardHeightPercent===.4 && FE.state.profile.layouts.default.override.keyboardHeightPercentLandscape===.4`, '两处 40% 已实际写入夹具的对应布局字段');
  assert.deepEqual((await measure()).frame, global40.frame);
  await click('pt-split');
  assert.deepEqual((await measure()).frame, global40.frame);
  console.log('✓ 显式横屏 40%、分体继承的 40%、全局滑杆 40% 共用同一个键盘尺寸');
  assert.deepEqual(errors, []);
}).catch(error => { console.error(error); process.exitCode = 1; });
