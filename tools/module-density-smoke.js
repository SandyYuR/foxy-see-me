'use strict';
const assert = require('node:assert/strict');
const {run} = require('./browser-harness');

run(async ({ev, send, sleep, errors}) => {
  let checks = 0;
  const check = async (expression, message) => { assert.ok(await ev(expression), message); checks++; console.log('✓ ' + message); };
  const viewport = (width, height, mobile) => send('Emulation.setDeviceMetricsOverride', {width, height, mobile, deviceScaleFactor:1});
  await viewport(1440, 960, false);
  await ev(`window.moduleUI = {
    by: id => document.getElementById(id),
    visible: el => !!el && el.checkVisibility(),
    open: id => document.getElementById(id).closest('details').open,
    summary: id => document.getElementById(id).closest('details').querySelector('summary'),
    change(id, value, type='change') {const el=this.by(id); el.value=value; el.dispatchEvent(new Event(type,{bubbles:true}));},
    activate: tab => FE.activateTab('tab-'+tab)
  }`);
  const pages = [['popup','popup','popup-keys'], ['theme','th','th-colors'], ['toolbar','tb','tb-main'], ['symbols','sym','sym-list']];
  for (const [tab, prefix, work] of pages) {
    await ev(`moduleUI.activate('${tab}')`);
    await check(`document.querySelectorAll('#tab-${tab} > details.card[open]').length===2 && moduleUI.open('${work}') && moduleUI.visible(moduleUI.by('${prefix}-import')) && moduleUI.visible(moduleUI.by('${prefix}-export'))`, tab + ' 默认只展开文件和主要任务，本页进出文件可见');
    const option = prefix === 'tb' ? 'tb-preview' : prefix + '-example';
    await check(`!moduleUI.visible(moduleUI.by('${option}')) && moduleUI.visible(moduleUI.summary('${option}'))`, tab + ' 低频操作有可见的原生展开入口');
  }
  await ev(`moduleUI.activate('theme');moduleUI.summary('th-example').focus()`);
  await send('Input.dispatchKeyEvent', {type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
  await send('Input.dispatchKeyEvent', {type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  await check(`moduleUI.open('th-example') && moduleUI.visible(moduleUI.by('th-load-example')) && moduleUI.by('th-example').closest('details').innerText.includes('Foxy 中选择')`, '仅用键盘可打开主题示例和安装说明');
  await ev(`const palette=FE.themeNewProfile();palette.name='测试配色';FE.loadThemeProfileText(JSON.stringify(palette));`);
  await check(`document.querySelectorAll('#th-colors .color-input').length===34 && [...document.querySelectorAll('#th-colors .color-input')].filter(moduleUI.visible).length===5`, '整体配色完整保留 34 个字段，初始只显示 5 个常用颜色');
  await ev(`document.querySelector('[data-palette-group="candidates"] summary').click();moduleUI.change('th-slot','dark');`);
  await check(`document.querySelector('[data-palette-group="candidates"]').open && [...document.querySelectorAll('[data-palette-group="candidates"] .color-input')].every(moduleUI.visible)`, '手动展开的颜色组在切换浅深配色后保持可编辑');
  await ev(`FE.loadThemeProfileText(JSON.stringify({type:'foxy.keyboard-theme',name:'异常配色',light:{keyTextColor:'not-a-color'},dark:{}}));`);
  await check(`moduleUI.open('th-validation') && moduleUI.visible(moduleUI.by('th-validation-count')) && moduleUI.by('th-validation').innerText.includes('keyTextColor')`, '主题错误直接展开并指出具体问题字段');
  await ev(`moduleUI.summary('th-validation').click();FE.renderThemeTab();`);
  await check(`!moduleUI.open('th-validation') && moduleUI.by('th-validation-count').innerText.includes('错误')`, '用户收起校验报告后，错误数量仍然可见');

  await ev(`moduleUI.activate('toolbar');FE.importToolbarText(JSON.stringify({type:'foxy.toolbar',toolbars:{main:['schema','clipboard'],expanded:['size']},buttons:{schema:{label:'方案'},clipboard:{label:'剪贴板'}}}),'工具栏.json');`);
  await check(`!moduleUI.by('tb-organize-main') && !moduleUI.by('tb-organize-expanded') && [...document.querySelectorAll('#tb-main .tb-row')].every(row=>moduleUI.visible(row.querySelector('.tb-drag-handle')) && [...row.querySelectorAll('button')].filter(moduleUI.visible).map(button=>button.textContent).join()==='↑,↓,移除,动作与图标')`, '工具栏每行直接提供拖动、移动、移除和编辑入口');
  await ev(`document.querySelector('#tb-main [title="下移"]').click();`);
  await check(`JSON.parse(FE.exportToolbarText()).toolbars.main.join()==='clipboard,schema' && moduleUI.visible(document.querySelector('#tb-main [data-tb-pin="clipboard"]')) && document.activeElement.closest('.tb-row').dataset.tbId==='schema' && !moduleUI.open('tb-expanded')`, '主栏可直接移动和固定，重绘保持焦点，不影响展开组开合');
  await ev(`moduleUI.summary('tb-json').click();moduleUI.change('tb-json','{未完成','input');moduleUI.by('tb-json-apply').click();`);
  await check(`moduleUI.visible(moduleUI.by('tb-json-status')) && moduleUI.by('tb-json-status').classList.contains('error') && FE.readToolbarJsonDraft()==='{未完成'`, '工具栏 JSON 应用错误出现在编辑框旁且原文保留');
  await ev(`moduleUI.summary('tb-reset').click();moduleUI.by('tb-reset').click();`);
  await check(`FE.readToolbarJsonDraft()==='{未完成' && JSON.parse(FE.exportToolbarText()).toolbars.main.join()==='clipboard,schema' && moduleUI.by('tb-status').innerText.includes('草稿')`, '未处理草稿时，恢复内置不会丢失文本或按钮顺序');

  await ev(`moduleUI.activate('popup');moduleUI.by('popup-new').value='new_key';moduleUI.change('popup-filter','不匹配','input');`);
  await check(`moduleUI.by('popup-new').value==='new_key'`, '过滤列表不会清空新键名称');
  await ev(`moduleUI.by('popup-add').click();`);
  await check(`FE.state.popupProfile.schemas[FE.state.popupSchema].new_key && moduleUI.by('popup-filter').value==='' && document.querySelector('#popup-keys .popup-key-card[open]')`, '新增弹出键后清除过滤并展开该键');
  await ev(`document.querySelector('#popup-keys button[aria-label="预览 new_key 的弹出效果"]').click();`);
  await check(`moduleUI.open('popup-preview') && FE.state.popupSelKey==='new_key' && document.activeElement===moduleUI.by('popup-preview').querySelector('select') && !moduleUI.visible(document.querySelector('.pp-color-src'))`, '从键直达其弹出预览，默认不显示颜色来源明细');
  await ev(`document.querySelector('#popup-preview details summary').click();document.querySelector('#popup-preview .pp-shift').click()`);
  await check(`moduleUI.visible(document.querySelector('.pp-color-src')) && moduleUI.by('popup-preview').innerText.includes('状态回退')`, '展开后可查来源，切换 Shift 不会折回');

  await ev(`moduleUI.activate('symbols');const fileInput=moduleUI.by('sym-import-file'), transfer=new DataTransfer();transfer.items.add(new File([JSON.stringify({type:'foxy.emoji',groups:[]})],'空表情.json',{type:'application/json'}));fileInput.files=transfer.files;fileInput.dispatchEvent(new Event('change',{bubbles:true}));`);
  for (let attempt = 0; attempt < 60 && !await ev(`FE.state.symbolKind==='emoji'`); attempt++) await sleep(50);
  await check(`moduleUI.by('sym-status').innerText.includes('已导入') && moduleUI.by('sym-checks').innerText.includes('groups') && moduleUI.visible(moduleUI.by('sym-checks'))`, '符号文件读取成功不覆盖空分组的校验错误');

  await viewport(360, 760, true);
  await send('Emulation.setTouchEmulationEnabled', {enabled:true,maxTouchPoints:1});
  const point = await ev(`(async()=>{const summary=moduleUI.summary('sym-example');summary.scrollIntoView({block:'center'});await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));const box=summary.getBoundingClientRect();return {x:box.left+box.width/2,y:box.top+box.height/2};})()`);
  await send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[point]});
  await send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
  await check(`moduleUI.open('sym-example') && moduleUI.visible(moduleUI.by('sym-load-example')) && moduleUI.by('sym-install').innerText.includes('foxy/frontend/emoji/')`, '真触摸可打开符号示例并看到当前类别对应的安装位置');
  for (const [tab] of pages) {
    await ev(`moduleUI.activate('${tab}')`);
    await check(`document.documentElement.scrollWidth<=document.documentElement.clientWidth+1`, tab + ' 360px 视口无整页横向溢出');
  }
  assert.deepEqual(errors, []);
  console.log(checks + ' module density browser checks passed.');
}).catch(error => { console.error(error); process.exitCode = 1; });
