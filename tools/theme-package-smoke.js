'use strict';
// Run against a real package directory; defaults to the workspace's two-theme fixture.
const fs = require('fs'), path = require('path'), assert = require('assert');
const packageDir = path.resolve(process.argv[2] || path.join(__dirname, '../../布局主题等/水彩+蓝狐狸主题'));
let checks = 0;
function ok(value, message) { assert.ok(value, message); checks++; console.log('✓ ' + message); }
function eq(a, b, message) { assert.deepStrictEqual(a, b, message); checks++; console.log('✓ ' + message); }
function filesIn(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? filesIn(path.join(dir, e.name)) : [path.join(dir, e.name)]); }
const files = filesIn(packageDir).map(file => ({ name: path.basename(file), relative: path.basename(packageDir) + '/' + path.relative(packageDir, file).replace(/\\/g, '/'), data: fs.readFileSync(file).toString('base64') }));
require('./browser-harness').run(async ({ send, ev, ready, sleep, root, errors }) => {
  const page = (fn, ...args) => ev('(' + fn.toString() + ')(' + args.map(v => JSON.stringify(v)).join(',') + ')');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  ok(await page(() => {
    const button = document.getElementById('op-import-folder'), input = document.getElementById('op-import-dir-file');
    let clicked = false; const click = input.click; input.click = () => { clicked = true; }; button.click(); input.click = click;
    return clicked && !button.closest('[hidden]');
  }), '常驻导入主题文件夹按钮可触发目录选择');
  await page(files => {
    const transfer = new DataTransfer();
    files.forEach(entry => {
      const bytes = Uint8Array.from(atob(entry.data), ch => ch.charCodeAt(0));
      const file = new File([bytes], entry.name);
      Object.defineProperty(file, 'webkitRelativePath', { value: entry.relative }); transfer.items.add(file);
    });
    const input = document.getElementById('op-import-dir-file'); input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  }, files);
  for (let i = 0; i < 100; i++) { if (await page(() => !!FE.state.folderPlan)) break; await sleep(50); }
  const layoutPaths = await page(() => FE.state.folderPlan.layouts.map(e => e.path));
  ok(layoutPaths.length >= 2, '一个文件夹识别两套主题的布局');
  const out = path.join(root, '../audit/theme-packages'); fs.mkdirSync(out, { recursive: true });
  let blueLayoutText = '', blueLayoutIcons = null;
  for (const name of ['水彩', '蓝狐狸', '水彩']) {
    const selected = layoutPaths.find(p => p.includes('/' + name + '/')); ok(selected, name + ' 布局存在');
    await page(selected => { const select = document.getElementById('op-folder-layout'); select.value = selected; document.getElementById('op-folder-load').click(); }, selected);
    await page(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    for (let i = 0; i < 100; i++) { if (await page(() => !!FE.state.previewFontName)) break; await sleep(20); }
    const state = await page(() => ({ layout: FE.state.folderLayoutPath, theme: FE.state.folderResources.theme.path, toolbar: FE.state.folderToolbar.path, errors: FE.state.validation.errors, unknown: FE.state.validation.issues.filter(i => i.code === 'unknown-icon').map(i => i.message), main: FE.state.toolbarConfig.main, font: FE.state.previewFontName, rows: document.querySelectorAll('#preview-toolbar .kbt-chip').length, icons: Object.keys(FE.state.toolbarIcons || {}).length }));
    eq(state.layout, selected, name + ' 切到指定布局');
    ok(state.theme.includes('/' + name + '/'), name + ' 配色来自同一子包');
    ok(state.toolbar.includes('/' + name + '/'), name + ' 工具栏来自同一子包');
    eq(state.errors, [], name + ' 布局没有校验错误');
    eq(state.main.length, 16, name + ' 保留原工具栏全部 16 个位置');
    ok(state.rows >= 16, name + ' 预览画出自定义按钮');
    ok(state.icons >= 15, name + ' 工具栏内联 SVG 完整载入');
    ok(state.font, name + ' 配套字体成功载入');
    if (name === '蓝狐狸') {
      eq(state.unknown, [], '蓝狐狸功能键目录补齐六个图标引用，不再误报缺图');
      const mappings = { 'my.转换': 'shi.svg', 'my.分词': '分词.svg', 'my.退格': 'del.svg', 'my.数字': 'F.svg', 'my.回车': 'ent.svg', 'my.语言切换': '中英.svg' };
      for (const [id, fileName] of Object.entries(mappings)) {
        const asset = files.find(file => file.relative.includes('/蓝狐狸/功能键/') && file.name === fileName);
        ok(await page((id, source) => {
          const payload = FE.state.profile.icons[id], expected = FE.iconMarkupFromPayload(source);
          const host = document.createElement('div'); FE.renderKeySample(host, { icon: id, label: id, tap: { type: 'key', key: 'A' } }, FE.state.profile);
          const icon = host.querySelector('.kb-icon-wrap');
          return FE.iconMarkupFromPayload(payload) === expected && !!icon && !host.querySelector('.kb-label');
        }, id, Buffer.from(asset.data, 'base64').toString('utf8')), id + ' 使用功能键/' + fileName + ' 并真实渲染');
      }
      ok(await page(() => ['shi','shi单击','shi锁定','中英','中英2','分词','大空格','del','ent','F'].every(stem => FE.iconMarkupFromPayload(FE.state.profile.icons['my.' + stem]))), '十个功能键 SVG 包括备用状态图完整进入 icons');
      ok(await page(() => document.getElementById('op-folder-report').textContent.includes('my.转换 ←') && document.getElementById('op-folder-report').textContent.includes('/功能键/shi.svg')), '导入报告明确列出功能键引用和实际来源路径');
      await page(() => { const create = URL.createObjectURL; window.__layoutDownload = null; URL.createObjectURL = function(blob) { window.__layoutDownload = blob.text(); return create.call(URL, blob); }; document.getElementById('op-export').click(); URL.createObjectURL = create; });
      blueLayoutText = await page(() => window.__layoutDownload);
      const exported = JSON.parse(blueLayoutText), original = JSON.parse(Buffer.from(files.find(file => file.relative === selected).data, 'base64').toString('utf8'));
      blueLayoutIcons = exported.icons;
      eq({ keys: exported.keys, layouts: exported.layouts, macros: exported.macros }, { keys: original.keys, layouts: original.layouts, macros: original.macros }, '补图和实际布局导出不改变原按键行为、变体和布局');
      ok(Object.keys(blueLayoutIcons).length >= 10, '实际布局下载包含功能键 SVG，脱离源目录也能载回');
    } else eq(state.unknown, [], '水彩完整图标映射不误报警');
    await page(() => FE.activateTab('tab-toolbar'));
    const source = await page(() => JSON.parse(FE.exportToolbarText()));
    const toolbarPath = files.find(f => f.relative === state.toolbar);
    const original = JSON.parse(Buffer.from(toolbarPath.data, 'base64').toString('utf8'));
    eq(source, original, name + ' 未编辑导出与工具栏原文结构一致');
    await page(() => document.querySelector('.preview-panel').scrollIntoView({ block: 'start' }));
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(shot.data, 'base64'));
  }
  // 单文件入口以及真实编辑、撤销、下载，不只测试模型互转。
  const singleFile = files.find(f => f.relative.includes('/蓝狐狸/') && f.name.includes('工具栏') && f.name.endsWith('.json'));
  const originalSingle = JSON.parse(Buffer.from(singleFile.data, 'base64').toString('utf8'));
  const untouched = await page(() => JSON.stringify({ profile: FE.state.profile, theme: FE.state.themeProfile }));
  await page(text => {
    const transfer = new DataTransfer(); transfer.items.add(new File([text], 'single-toolbar.json', { type: 'application/json' }));
    const input = document.getElementById('tb-import-file'); input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  }, JSON.stringify(originalSingle));
  for (let i = 0; i < 100; i++) { if (await page(() => FE.state.folderToolbar && FE.state.folderToolbar.name === 'single-toolbar.json')) break; await sleep(20); }
  eq(await page(() => JSON.parse(FE.exportToolbarText())), originalSingle, '单独导入工具栏 JSON 后保持源文件全部字段');
  eq(await page(() => JSON.stringify({ profile: FE.state.profile, theme: FE.state.themeProfile })), untouched, '单独导入工具栏不覆盖布局与配色');
  const originalOrder = originalSingle.toolbars.main.slice();
  await page(() => document.querySelector('#tb-main .tb-row button[title="下移"]').click());
  const moved = originalOrder.slice(); [moved[0], moved[1]] = [moved[1], moved[0]];
  eq(await page(() => FE.state.toolbarConfig.main), moved, '真实下移按钮只交换目标两个位置');
  await page(() => document.getElementById('top-undo').click());
  eq(await page(() => FE.state.toolbarConfig.main), originalOrder, '工具栏排序可统一撤销');
  await page(() => document.getElementById('top-redo').click());
  eq(await page(() => FE.state.toolbarConfig.main), moved, '工具栏排序可统一重做');
  const renamedId = originalOrder[0];
  await page(id => { const input = Array.from(document.querySelectorAll('[data-tb-label]')).find(el => el.dataset.tbLabel === id); input.value = '自定义方案'; input.dispatchEvent(new Event('change', { bubbles: true })); }, renamedId);
  const expectedEdited = JSON.parse(JSON.stringify(originalSingle)); expectedEdited.toolbars.main = moved; expectedEdited.buttons[renamedId].label = '自定义方案';
  eq(await page(() => JSON.parse(FE.exportToolbarText())), expectedEdited, '改名排序后仅修改目标字段，动作、容器、SVG保持原样');
  ok(await page(() => document.getElementById('toolbar-file-status').textContent.includes('修改尚未导出')), '工具栏编辑后显示尚未导出');
  await page(() => {
    const create = URL.createObjectURL; window.__toolbarDownload = null;
    URL.createObjectURL = function(blob) { window.__toolbarDownload = blob.text(); return create.call(URL, blob); };
    document.getElementById('tb-export').click(); URL.createObjectURL = create;
  });
  eq(await page(() => window.__toolbarDownload.then(JSON.parse)), expectedEdited, '实际导出按钮生成含编辑结果的工具栏 JSON');
  ok(await page(() => document.getElementById('toolbar-file-status').textContent.includes('与最近生成的下载一致')), '工具栏下载状态与实际导出同步');
  await page(() => { const checkbox = document.querySelector('[data-tb-active="size"]'); checkbox.checked = true; checkbox.dispatchEvent(new Event('change', { bubbles: true })); });
  ok(await page(() => FE.state.toolbarPreviewActive.size === true), '尺寸按钮可模拟激活态');
  await page(() => document.getElementById('tb-reset').click());
  eq(await page(() => ({ raw: FE.state.toolbarRaw, config: FE.state.toolbarConfig, icons: FE.state.toolbarIcons, active: FE.state.toolbarPreviewActive })), { raw: null, config: null, icons: {}, active: {} }, '回到内置顺序清除工具栏源模型、图标与临时激活态');
  eq(await page(() => JSON.stringify({ profile: FE.state.profile, theme: FE.state.themeProfile })), untouched, '工具栏重置不改变布局与配色');
  await page(() => document.getElementById('top-undo').click());
  eq(await page(() => JSON.parse(FE.exportToolbarText())), expectedEdited, '工具栏重置也能一次撤销');
  const invalidBefore = await page(() => FE.exportToolbarText());
  eq(await page(() => FE.importToolbarText('{invalid', 'bad.json').ok), false, '非法工具栏 JSON 给出失败结果');
  eq(await page(() => FE.exportToolbarText()), invalidBefore, '失败导入保留当前工具栏');
  for (const name of ['my.转换', 'my.分词', 'my.退格', 'my.数字', 'my.回车', 'my.语言切换']) {
    ok(await page(name => { const host = document.createElement('div'); FE.renderKeySample(host, { icon: name, label: 'fallback:' + name, tap: { type: 'key', key: 'A' } }, { layouts: {} }); const label = host.querySelector('.kb-label'); return !!label && label.textContent === 'fallback:' + name && !host.querySelector('.kb-icon-wrap'); }, name), '缺失图标 ' + name + ' 真实渲染回落文字');
  }
  const iconBefore = await page(() => FE.exportToolbarText());
  await page(() => FE.importToolbarIcons([{ name: '设置.svg', text: '<svg viewBox="0 0 24 24"><path d="M0 0h13v13H0z"/></svg>' }]));
  ok(await page(before => FE.exportToolbarText() !== before, iconBefore), '导入SVG进入独立工具栏导出');
  await page(() => document.getElementById('top-undo').click());
  eq(await page(() => FE.exportToolbarText()), iconBefore, 'SVG替换可统一撤销');
  await page(() => FE.clearToolbarIcons());
  ok(await page(() => Object.keys(FE.state.toolbarIcons).length === 0), '清除工具栏图标立即生效');
  await page(() => document.getElementById('top-undo').click());
  eq(await page(() => FE.exportToolbarText()), iconBefore, '清除图标可统一撤销');
  for (const width of [320, 393]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 852, deviceScaleFactor: 1, mobile: true });
    await page(() => { FE.activateTab('tab-toolbar'); document.getElementById('tab-toolbar').scrollIntoView({ block: 'start' }); });
    await page(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const fit = await page(() => ({ width: window.innerWidth, scroll: document.documentElement.scrollWidth }));
    ok(fit.scroll <= fit.width + 1, width + 'px 工具栏编辑页没有横向溢出');
    if (width === 393) {
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(out, 'toolbar-mobile.png'), Buffer.from(shot.data, 'base64'));
    }
  }
  await page(() => FE.autosaveDraft());
  const before = await page(() => JSON.stringify({ raw: FE.state.toolbarRaw, config: FE.state.toolbarConfig, icons: FE.state.toolbarIcons }));
  await send('Page.reload'); await sleep(200); await ready();
  eq(await page(() => JSON.stringify({ raw: FE.state.toolbarRaw, config: FE.state.toolbarConfig, icons: FE.state.toolbarIcons })), before, '刷新完整恢复工具栏源文档、顺序与图标');
  await page(text => FE.applyProfileText(text), blueLayoutText);
  eq(await page(() => FE.state.profile.icons), blueLayoutIcons, '布局 JSON 重新导入保留全部功能键图标');
  eq(await page(() => FE.state.validation.issues.filter(issue => issue.code === 'unknown-icon')), [], '脱离源文件夹重载布局仍无缺图警告');
  await page(() => FE.autosaveDraft());
  await send('Page.reload'); await sleep(200); await ready();
  eq(await page(() => FE.state.profile.icons), blueLayoutIcons, '刷新恢复功能键 icons，无需再次选择 SVG 文件');
  eq(errors, [], '真实浏览器运行无未捕获异常');
  console.log('主题套件冒烟：' + checks + ' checks passed');
}).catch(error => { console.error(error); process.exitCode = 1; });
