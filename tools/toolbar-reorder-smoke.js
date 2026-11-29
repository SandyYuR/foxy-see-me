'use strict';
const assert = require('node:assert/strict');
const {run} = require('./browser-harness');

run(async ({send, ev, ready, sleep, errors}) => {
  const page = (callback, ...args) => ev(`(${callback})(${args.map(value => JSON.stringify(value)).join(',')})`);
  const frame = () => page(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
  const moveMark = () => page(() => !!document.querySelector('.tb-row-dragging, .tb-drop-after, .tb-drop-before'));
  const order = () => page(() => JSON.parse(FE.exportToolbarText()));
  const history = () => page(() => FE.state.history.length);
  const scroll = () => page(() => scrollY);
  const viewport = async (width, height, mobile) => {
    await send('Emulation.setDeviceMetricsOverride', {width, height, mobile, deviceScaleFactor: 1});
    await send('Emulation.setTouchEmulationEnabled', {enabled: mobile, ...(mobile ? {maxTouchPoints: 1} : {})});
    await frame();
  };
  const position = async (group, index, selector) => {
    const result = await page((group, index, selector) => {
      const row = document.querySelectorAll(`#tb-${group} .tb-row`)[index];
      const target = row && (selector ? row.querySelector(selector) : row);
      if (!target) return null;
      const rect = target.getBoundingClientRect();
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      return {x, y, hit: target.contains(document.elementFromPoint(x, y)), width: rect.width, height: rect.height};
    }, group, index, selector || null);
    assert.ok(result && result.hit, `点不到 ${group}[${index}] ${selector || ''}: ${JSON.stringify(result)}`);
    return result;
  };
  const scrollToRow = async (group, index) => {
    await page((group, index) => document.querySelectorAll(`#tb-${group} .tb-row`)[index].scrollIntoView({block: 'center'}), group, index);
    await frame();
  };
  const press = async (key, virtual) => {
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', {type, key, code: key, windowsVirtualKeyCode: virtual, ...(type === 'keyDown' && key === 'Enter' ? {text: '\r'} : {})});
  };
  const mouse = (type, {x, y}) => send('Input.dispatchMouseEvent', {type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1});
  const touch = (type, point) => send('Input.dispatchTouchEvent', {type, touchPoints: point ? [{x: point.x, y: point.y, id: 1}] : []});
  const src = {
    type: 'foxy.toolbar', version: 7,
    toolbars: {main: ['schema', 'clipboard', 'schema', 'text_services'], expanded: ['size', 'one_hand', 'voice'], other: ['untouched']},
    buttons: {schema: {label: '测试方案', click: {type: 'app', action: 'switch_schema'}, extra: {keep: true}}},
    pins: {schema: 'left', text_services: 'right'}, containers: {other: {trigger: 'settings', contents: ['clipboard']}}
  };

  await viewport(1440, 900, false);
  assert.ok(await page(doc => {
    FE.activateTab('tab-toolbar');
    document.querySelector('#tb-expanded').closest('details').open = true;
    return FE.importToolbarText(JSON.stringify(doc), '排序.json').ok;
  }, src));
  await scrollToRow('main', 2);
  const base = await history(), before = await scroll();
  await page(() => { window.draggedRow = document.querySelectorAll('#tb-main .tb-row')[2]; });
  const from = await position('main', 2, '.tb-drag-handle'), to = await position('main', 3, '.tb-ops .danger');
  await mouse('mousePressed', from);
  await mouse('mouseMoved', await position('main', 1, '.tb-name'));
  await mouse('mouseMoved', to);
  assert.ok(await page(() => window.draggedRow === document.querySelectorAll('#tb-main .tb-row')[2] && !!document.querySelector('#tb-main .tb-drop-after')));
  assert.equal(await history(), base);
  assert.deepEqual(await order(), src);
  await mouse('mouseReleased', to);
  await frame();
  const sorted = structuredClone(src);
  sorted.toolbars.main = ['schema', 'clipboard', 'text_services', 'schema'];
  delete sorted.pins.text_services;
  assert.deepEqual(await order(), sorted);
  assert.equal(await history(), base + 1);
  assert.ok(await page(() => document.activeElement === document.querySelectorAll('#tb-main .tb-row')[3] && !document.querySelector('dialog[open]')));
  assert.ok(Math.abs(await scroll() - before) < 2, '拖动落下后保持页面滚动位置');
  assert.ok(!await moveMark());
  console.log('✓ 桌面真实鼠标拖动按下标移重复项，拖动中不刷新，松手不误点移除且只提交一次');

  await page(() => document.getElementById('top-undo').click());
  assert.deepEqual(await order(), src);
  await page(() => document.getElementById('top-redo').click());
  assert.deepEqual(await order(), sorted);
  await scrollToRow('main', 3);
  const crossFrom = await position('main', 3, '.tb-drag-handle'), crossTo = await position('expanded', 0, '.tb-name');
  await mouse('mousePressed', crossFrom);
  await mouse('mouseMoved', crossTo);
  await mouse('mouseReleased', crossTo);
  await mouse('mousePressed', crossFrom);
  await mouse('mouseMoved', await position('main', 2, '.tb-name'));
  await press('Escape', 27);
  await mouse('mouseReleased', await position('main', 2, '.tb-name'));
  assert.equal(await history(), base + 1);
  assert.deepEqual(await order(), sorted);
  assert.ok(!await moveMark());
  console.log('✓ 撤销重做只移动一次；跨组释放和 Escape 取消都不改文件');

  await page(() => document.querySelector('#tb-expanded .tb-move-down').focus());
  await press('Enter', 13);
  sorted.toolbars.expanded = ['one_hand', 'size', 'voice'];
  assert.deepEqual(await order(), sorted);
  assert.ok(await page(() => document.activeElement === document.querySelectorAll('#tb-expanded .tb-move-down')[1]));
  console.log('✓ 展开组可用键盘移动并把焦点还给对应的移动按钮');

  await viewport(320, 667, true);
  await scrollToRow('expanded', 1);
  const finger = await position('expanded', 1, '.tb-drag-handle'), destination = await position('expanded', 2, '.tb-name');
  const mobileBase = await history();
  assert.ok(finger.width >= 44 && finger.height >= 44);
  assert.ok(await page(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.tb-ops button, .tb-pin')].every(node => node.getBoundingClientRect().height >= 44)));
  await touch('touchStart', finger);
  await touch('touchMove', destination);
  assert.ok(await moveMark());
  await touch('touchCancel');
  assert.deepEqual(await order(), sorted);
  assert.equal(await history(), mobileBase);
  assert.ok(!await moveMark());
  await touch('touchStart', finger);
  await touch('touchMove', destination);
  await touch('touchEnd');
  await frame();
  sorted.toolbars.expanded = ['one_hand', 'voice', 'size'];
  assert.deepEqual(await order(), sorted);
  assert.equal(await history(), mobileBase + 1);
  console.log('✓ 320px 触屏把手与控件至少 44px，无横向溢出；真实触摸可取消后重新排序');

  await scrollToRow('main', 2);
  const label = await position('main', 2, '.tb-name'), top = await scroll();
  await touch('touchStart', label);
  await touch('touchMove', {x: label.x, y: label.y - 60});
  await touch('touchMove', {x: label.x, y: label.y - 125});
  await touch('touchEnd');
  await frame();
  assert.ok(await scroll() > top + 30 && !await moveMark());
  assert.equal(await history(), mobileBase + 1);
  console.log('✓ 在把手以外滑动仍是自然滚动，不会误排');

  const draft = '{未完成';
  await page(draft => {
    const area = document.getElementById('tb-json');
    area.value = draft;
    area.dispatchEvent(new Event('input', {bubbles: true}));
  }, draft);
  await scrollToRow('expanded', 1);
  await touch('touchStart', await position('expanded', 1, '.tb-drag-handle'));
  await touch('touchMove', await position('expanded', 2, '.tb-name'));
  await touch('touchEnd');
  assert.deepEqual(await order(), sorted);
  assert.equal(await history(), mobileBase + 1);
  assert.ok(await page(draft => FE.readToolbarJsonDraft() === draft && document.getElementById('tb-status').textContent.includes('草稿'), draft));
  await send('Page.reload'); await sleep(180); await ready();
  assert.deepEqual(await order(), sorted);
  assert.ok(await page(draft => FE.readToolbarJsonDraft() === draft && FE.state.activeTab === 'tab-toolbar' && document.querySelector('#tb-expanded').closest('details').open, draft));
  console.log('✓ 未应用 JSON 拦住拖动，刷新后已排顺序、草稿和所展开的组都保留');

  assert.deepEqual(errors, []);
  console.log('Toolbar reorder browser checks passed.');
}).catch(error => { console.error(error); process.exitCode = 1; });
