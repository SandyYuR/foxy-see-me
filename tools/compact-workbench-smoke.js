'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {run} = require('./browser-harness');

run(async ({send, ev, ready, sleep, root, errors}) => {
  const out = path.join(root, '..', 'audit', 'compact-workbench');
  fs.mkdirSync(out, {recursive: true});
  const geometry = [];
  let checks = 0;
  function check(value, message) { assert.ok(value, message); checks++; console.log('✓ ' + message); }
  const page = (callback, ...args) => ev(`(${callback})(${args.map(value => JSON.stringify(value)).join(',')})`);
  const frame = () => page(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
  async function press(key) {
    const code = key === ' ' ? 'Space' : key, virtual = {Enter:13,' ':32,Tab:9,Escape:27,ArrowDown:40}[key];
    for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent', {type,key,code,windowsVirtualKeyCode:virtual,
      ...(key === 'Enter' && type === 'keyDown' ? {text:'\r'} : {})});
  }
  async function focus(selector) { await page(selector => document.querySelector(selector).focus({preventScroll:true}), selector); }
  async function point(selector) {
    return page(selector => {
      const node = document.querySelector(selector), rect = node.getBoundingClientRect();
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      return {x,y,top:rect.top,bottom:rect.bottom,visible:rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight &&
        rect.left >= 0 && rect.right <= innerWidth && !node.disabled && node.contains(document.elementFromPoint(x,y))};
    }, selector);
  }
  async function clickAt(position, mobile) {
    const {x,y} = position;
    if (mobile) {
      await send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x,y}]});
      await send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
    } else {
      for (const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent', {type,x,y,button:'left',clickCount:1});
    }
    await frame();
  }
  async function tabTo(id) {
    for (let steps = 0; steps < 5; steps++) {
      await press('Tab');
      if (await page(id => document.activeElement.id === id, id)) return;
    }
    throw Error('Tab 未到达 ' + id);
  }
  async function viewport(width, height) {
    const mobile = width < 640;
    await send('Emulation.setDeviceMetricsOverride', {width,height,deviceScaleFactor:1,mobile});
    await send('Emulation.setTouchEmulationEnabled', {enabled:mobile,...(mobile ? {maxTouchPoints:1} : {})});
    await page(() => { FE.state.cacheRestoring = true; localStorage.removeItem(FE.DRAFT_STORAGE_KEY); });
    await send('Page.reload'); await sleep(180); await ready(); await frame();
  }
  for (const [width,height] of [[1440,900],[1366,768],[390,844],[320,667]]) {
    await viewport(width,height);
    const size = `${width}×${height}`, mobile = width < 640;
    await page(() => {
      window.fileProbe = {buttons:[],requests:0,downloads:[]};
      document.addEventListener('click', event => {
        const target = event.target;
        if (event.isTrusted && target.matches('#op-import,#op-export')) fileProbe.buttons.push(target.id);
        if (target.id === 'op-import-file') { event.preventDefault(); fileProbe.requests++; }
        if (target.matches('a[download]')) {
          event.preventDefault();
          fileProbe.downloads.push(fetch(target.href).then(response => response.json()).then(doc => ({name:target.download,layouts:Object.keys(doc.layouts)})));
        }
      }, true);
    });
    const importer = await point('#op-import'), exporter = await point('#op-export');
    check(importer.visible && exporter.visible && await page(() => scrollY === 0 && document.documentElement.scrollWidth <= innerWidth), size + ' 首屏不滚动即可命中完整的导入、导出按钮');
    geometry.push({width,height,importBottom:importer.bottom,exportBottom:exporter.bottom});
    const shot = await send('Page.captureScreenshot', {format:'png'});
    fs.writeFileSync(path.join(out, `initial-${width}x${height}.png`), Buffer.from(shot.data, 'base64'));
    await clickAt(importer,mobile); await clickAt(exporter,mobile);
    check(await page(async () => fileProbe.buttons.join() === 'op-import,op-export' && fileProbe.requests === 1 && fileProbe.downloads.length === 1 &&
      (await fileProbe.downloads[0]).layouts.includes(FE.state.layoutName)), size + ' 真实' + (mobile ? '触摸' : '鼠标') + '分别启动文件选择和布局下载');
    await page(() => document.getElementById('op-import').closest('details').querySelector('summary').focus({preventScroll:true}));
    await tabTo('op-import'); await press('Enter'); await tabTo('op-export'); await press(' ');
    check(await page(async () => fileProbe.buttons.join() === 'op-import,op-export,op-import,op-export' && fileProbe.requests === 2 && fileProbe.downloads.length === 2 &&
      (await fileProbe.downloads[1]).name === FE.state.fileName), size + ' Tab 可到达两个入口，回车导入、空格导出有效');
    await page(() => window.scrollTo(0,0)); await focus('#workspace-options > summary'); await press('Enter'); await press('Tab');
    check(await page(() => {const menu=document.getElementById('workspace-options');return menu.open && menu.querySelector('.workspace-options-body').contains(document.activeElement);}), size + ' 工作区选项可用键盘展开并进入');
    await press('Escape');
    check(await page(() => !document.getElementById('workspace-options').open && document.activeElement.matches('#workspace-options > summary')), size + ' Esc 关闭菜单并归还触发器焦点');
    await press(' '); const outside = await point('#draft-save-status');
    assert.ok(outside.visible && await page(() => document.getElementById('workspace-options').open), size + ' 选项外有可点击位置');
    await clickAt(outside,mobile);
    check(await page(() => !document.getElementById('workspace-options').open), size + ' 点击菜单外会关闭');
  }

  await viewport(1440,900);
  const names = ['default','alpha','beta','gamma','delta'];
  function loadLayouts(names) {
    const layouts = Object.fromEntries(names.map(name => [name,{sections:[{type:'rows',rows:[[{ref:'rime.a'}]]}]}]));
    return page(layouts => FE.applyProfileText(JSON.stringify({type:'foxy.keyboard-layout',layouts})), layouts);
  }
  await loadLayouts(names.slice(0,4));
  check(await page(() => document.querySelectorAll('#layout-tabs button').length === 4 && !document.querySelector('#layout-tabs select')), '四个布局仍可直接点选');
  await loadLayouts(names);
  check(await page(names => {const host=document.getElementById('layout-tabs'),picker=host.querySelector('select');return host.children.length === 1 && picker &&
    picker.getAttribute('aria-label') && JSON.stringify(Array.from(picker.options, option => option.value)) === JSON.stringify(names);}, names), '第五个布局触发单一具名选择器，没有重复按钮');
  await page(() => {window.committed = JSON.stringify(FE.state.profile);window.undoCount = FE.state.history.length;});
  await focus('#preview-kb button.kb-key'); await press('Enter'); await focus('#key-inspector [aria-label="按键标签"]');
  await send('Input.insertText', {text:'不提交的键草稿'});
  await focus('#layout-tabs select'); await press('ArrowDown');
  const aligns = name => page(name => FE.state.layoutName === name && document.querySelector('#layout-tabs select').value === name && document.getElementById('layout-select').value === name, name);
  check(await aligns('default') && await page(() => !!document.querySelector('dialog[open]')), '有按键草稿时选择新布局，确认前两个选择器都保留原选项');
  async function decision(label) {
    await page(label => Array.from(document.querySelector('dialog[open]').querySelectorAll('button')).find(button => button.textContent === label).focus(), label);
    await press('Enter'); await frame();
  }
  await decision('继续编辑');
  check(await aligns('default') && await page(() => !document.querySelector('dialog[open]') && FE.state.editSession.target.layoutName === 'default' &&
    FE.state.editSession.draft.label === '不提交的键草稿' && JSON.stringify(FE.state.profile) === committed && FE.state.history.length === undoCount), '取消换布局不会错位、丢草稿、改文档或写撤销');
  await focus('#layout-tabs select'); await press('ArrowDown'); await decision('放弃并继续');
  check(await aligns('alpha') && await page(() => !FE.state.editSession && JSON.stringify(FE.state.profile) === committed), '明确放弃后两个选择器才一起切换布局');

  const invalid = '{ "layouts": ';
  if (!await page(() => document.getElementById('layout-json-card').open)) {await focus('#layout-json-card > summary'); await press('Enter');}
  await page(() => {const field=document.getElementById('json-editor');field.focus();field.select();}); await send('Input.insertText',{text:invalid});
  for (const tab of ['keys','actions']) {
    await focus('#layout-json-card > summary'); await press('Enter'); await focus('#nav-'+tab); await press('Enter');
    check(await page(tab => FE.state.activeTab === 'tab-'+tab && !document.getElementById('layout-json-card').open &&
      document.getElementById('current-file').classList.contains('has-draft') && document.getElementById('current-file').innerText.includes('未应用') &&
      document.getElementById('jump-json-draft').checkVisibility(), tab), tab + ' 页明确展示未应用布局草稿和查看入口');
    await focus('#jump-json-draft'); await press('Enter'); await frame();
    check(await page(invalid => {const field=document.getElementById('json-editor');return FE.state.activeTab === 'tab-layout' && document.getElementById('layout-json-card').open &&
      document.activeElement === field && field.checkVisibility() && field.value === invalid && FE.state.jsonDirty &&
      JSON.stringify(FE.state.profile) === committed && FE.state.history.length === undoCount;}, invalid), tab + ' 的查看草稿返回并聚焦布局 JSON，未完成原文与正式文档、撤销历史隔离');
  }
  check(!errors.length, '浏览器没有未处理异常：' + JSON.stringify(errors));
  fs.writeFileSync(path.join(out,'results.json'), JSON.stringify({checks,geometry},null,2));
  console.log(checks + ' compact workbench checks passed');
}).catch(error => { console.error(error.stack); process.exitCode=1; });
