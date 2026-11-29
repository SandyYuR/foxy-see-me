'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const {run} = require('./browser-harness');
let checks = 0;
run(async ({ev, send, sleep, ready, errors, root}) => {
  const page = (fn, ...args) => ev('(' + fn.toString() + ')(' + args.map(arg => JSON.stringify(arg)).join(',') + ')');
  function check(condition, title) { assert.ok(condition, title); checks++; console.log('✓ ' + title); }
  const set = (id, value, type = 'change') => page((id, value, type) => {
    const input = document.getElementById(id); input.value = value; input.dispatchEvent(new Event(type, {bubbles:true}));
  }, id, value, type);
  const shotDir = path.join(root, '..', 'audit', 'bdb2285');
  fs.mkdirSync(shotDir, {recursive:true});
  async function shot(name) {
    const picture = await send('Page.captureScreenshot', {format:'png'});
    fs.writeFileSync(path.join(shotDir, name + '.png'), Buffer.from(picture.data, 'base64'));
  }
  async function checkUpperCorners(label) {
    const bounds = await page(async () => {
      const keyboard = document.getElementById('preview-kb');
      document.querySelector('.preview-stage').style.backgroundColor = '#17476f';
      keyboard.scrollIntoView({block:'center'});
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = keyboard.getBoundingClientRect();
      return {left:rect.left, right:rect.right, top:rect.top, viewport:innerWidth};
    });
    const {data} = await send('Page.captureScreenshot', {format:'png', captureBeyondViewport:false});
    const colors = await page(async (encoded, bounds) => {
      const image = new Image(); image.src = 'data:image/png;base64,' + encoded; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
      const scale = image.width / bounds.viewport;
      return [bounds.left - 2, bounds.left + 1, bounds.right - 1, (bounds.left + bounds.right) / 2].map(column =>
        [...context.getImageData(Math.floor(column * scale), Math.floor((bounds.top + 1) * scale), 1, 1).data].join(','));
    }, data, bounds);
    await page(() => document.querySelector('.preview-stage').style.removeProperty('background-color'));
    check(colors[0] === '23,71,111,255' && colors[1] === colors[0] && colors[2] === colors[0] && colors[3] !== colors[0],
      label + '：两侧上角露出舞台底色，顶部中央仍绘制键盘（' + colors.join(' / ') + '）');
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  for (const theme of ['light', 'dark']) {
    check(await page(theme => {
      document.getElementById('site-theme-' + theme).click();
      function background(element) {
        for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
          const color = getComputedStyle(ancestor).backgroundColor;
          if (color !== 'rgba(0, 0, 0, 0)') return color;
        }
      }
      return ['.preview-panel[open]', '#tab-layout .module-file-card[open]'].every(selector => {
        const card = document.querySelector(selector), heading = card.querySelector(':scope > summary');
        return background(heading) === background(card) && background(heading.nextElementSibling) === background(card);
      });
    }, theme), theme + '：预览与布局文件的展开标题行共用卡片底色');
  }
  await page(() => document.getElementById('site-theme-auto').click());
  for (const width of [1440, 390, 320]) {
    const mobile = width < 600;
    await send('Emulation.setDeviceMetricsOverride', {width, height:900, deviceScaleFactor:1, mobile});
    await send('Emulation.setTouchEmulationEnabled', {enabled:mobile});
    await page(() => { window.scrollTo(0, 0); FE.renderPreviewOnly(); });
    await sleep(170);
    const selectors = ['#preview-panel-title', '#preview-state-controls > summary', '#preview-appearance-controls > summary'];
    const positions = () => page(selectors => selectors.map(selector => document.querySelector(selector).getBoundingClientRect().toJSON()), selectors);
    const baseline = await positions();
    for (const index of [1, 2]) {
      const {left, top, width:buttonWidth, height} = baseline[index];
      const point = {x:left + buttonWidth / 2, y:top + height / 2};
      async function activateAtBaseline() {
        if (mobile) {
          await send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[point]});
          await send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
        } else {
          await send('Input.dispatchMouseEvent', {type:'mousePressed', button:'left', clickCount:1, ...point});
          await send('Input.dispatchMouseEvent', {type:'mouseReleased', button:'left', clickCount:1, ...point});
        }
      }
      await activateAtBaseline();
      const opened = await page(selector => {
        const summary = document.querySelector(selector), panel = summary.parentElement;
        return panel.open && summary.nextElementSibling.getBoundingClientRect().top >= summary.getBoundingClientRect().bottom;
      }, selectors[index]);
      assert.deepEqual(await positions(), baseline, width + 'px 展开时标题与两个入口不移动');
      await activateAtBaseline();
      check(opened && !await page(selector => document.querySelector(selector).parentElement.open, selectors[index]),
        width + 'px ' + (index === 1 ? '状态' : '预览外观') + '展开不移位，原位再次点击收起');
    }
  }
  await send('Emulation.setTouchEmulationEnabled', {enabled:false});
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await sleep(170);
  const ids = () => page(() => Array.from(document.querySelectorAll('#preview-toolbar .kbt-chip'), node => node.dataset.toolbarBtn));
  check((await ids()).join() === 'schema,deploy,settings,clipboard,text_services,keyboard_tools,rime_switches,hide_keyboard', '首次打开只绘制 APK 内置主栏');
  await checkUpperCorners('原生主栏');
  await set('pt-toolbar-view', 'container:keyboard_tools');
  check((await ids()).includes('split_keyboard') && !(await ids()).includes('keyboard_tools'), '工具组替换主栏中的触发按钮');
  await set('pt-toolbar-view', 'container:rime_switches');
  check((await ids()).includes('switch:ascii_punct'), '展开输入法开关显示内置方案的三项');
  await set('pt-toolbar-view', 'overview');
  check((await ids()).includes('voice') && await page(() => !JSON.parse(FE.exportToolbarText()).toolbars.expanded.includes('voice')), '总览中的额外样本不进入文件');
  const toolbar = { type:'foxy.toolbar', toolbars:{main:['schema','custom','clipboard'],expanded:[]}, buttons:{custom:{click:{type:'app',action:'toggle_text_service'},processingIcon:'svg:<svg viewBox="0 0 5 5"><circle cx="2" cy="2" r="2"/></svg>'}}, pins:{schema:'left',clipboard:'right'} };
  await page(doc => { FE.activateTab('tab-toolbar'); FE.importToolbarText(JSON.stringify(doc), '固定工具栏.json'); }, toolbar);
  await set('pt-toolbar-view', 'main');
  check(await page(() => document.querySelector('.kbt-pinned-left .kbt-chip').dataset.toolbarBtn === 'schema' && document.querySelector('.kbt-track .kbt-chip').dataset.toolbarBtn === 'custom'), '固定按钮与中央滚动区相互独立');
  await page(() => { const field = document.querySelector('[aria-label="文本处理图标状态"]'); field.value = 'processingIcon'; field.dispatchEvent(new Event('change')); });
  check(await page(() => !!document.querySelector('#preview-toolbar [data-toolbar-btn="custom"][data-service-slot="processingIcon"] svg circle')), '文本服务按当前阶段绘制自订状态图标');
  await set('tb-json', '{未完成', 'input');
  check(await page(() => document.getElementById('current-file').textContent.includes('有未应用 JSON 草稿')), '当前文件提示区分网页草稿和已应用文件');
  await page(() => document.getElementById('tb-export').click());
  check(await page(() => !!document.querySelector('dialog[open]') && document.querySelector('dialog[open]').textContent.includes('应用 JSON 并导出')), '工具栏草稿也经过导出守卫');
  await page(() => Array.from(document.querySelector('dialog[open]').querySelectorAll('button')).find(button => button.textContent === '返回 JSON').click());
  check(await page(() => document.activeElement.id === 'tb-json'), '返回 JSON 将焦点送回未应用的文本');
  await send('Page.reload'); await ready();
  check(await page(() => document.getElementById('tb-json').value === '{未完成' && JSON.parse(FE.exportToolbarText()).pins.clipboard === 'right'), '刷新保留未应用文本和原工具栏');
  await page(() => document.getElementById('tb-json-discard').click());
  await set('section-jump', 'tb-labels');
  check(await page(() => document.activeElement.closest('details').dataset.workspaceSection === 'tb-labels'), '本页定位会展开并聚焦目标分区');
  await page(() => {
    document.getElementById('pt-shift').click(); document.getElementById('pt-ascii').click();
    window.checkPreview = [JSON.stringify(FE.state.profile), FE.state.history.length];
  });
  check(await page(() => document.getElementById('pt-state-summary').textContent.includes('SHIFT')), '收起模拟控件也能看到生效状态');
  await page(() => document.getElementById('pt-clear-states').click());
  check(await page(() => !FE.state.status.shift && !FE.state.status.ascii_mode && document.getElementById('pt-clear-states').disabled && JSON.stringify(FE.state.profile) === checkPreview[0] && FE.state.history.length === checkPreview[1]), '清除按键状态不改文件或撤销历史');
  await page(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 20; canvas.height = 10;
    const context = canvas.getContext('2d'); context.fillStyle = '#9d4c24'; context.fillRect(0,0,20,10);
    const blob = await new Promise(resolve => canvas.toBlob(resolve));
    const file = new File([blob], 'paper.png', {type:'image/png'});
    const icons = [{path:'pack/themes/art/paper.png',file}, {path:'other/themes/art/unrelated.png',file}];
    FE.applyAssetsFromPlan({themes:[{path:'pack/themes/default.json'}], assets:icons});
    FE.activateTab('tab-theme');
    FE.loadThemeProfileText(JSON.stringify({type:'foxy.keyboard-theme',name:'本地图片',light:{wholeKeyboardImage:'art/paper.png',keyboardBackgroundImage:'art/paper.png',keyboardBackgroundScale:'fill',candidateBarImage:'art/paper.png',backgroundBlurRadius:0},dark:{wholeKeyboardImage:'art/unrelated.png'}}));
  });
  for (let attempt = 0; attempt < 80 && !await page(() => !!document.querySelector('.kb-key-area.theme-image-region')); attempt++) await sleep(50);
  check(await page(() => ['#preview-kb','.kb-key-area','#preview-toolbar'].every(selector => getComputedStyle(document.querySelector(selector),'::before').backgroundImage.includes('blob:'))), '真实位图渲染到整张、按键区与工具栏三个区域');
  await checkUpperCorners('叠加本地位图');
  check(await page(() => JSON.stringify(FE.themeImageRect(100,100,200,100,'cover',{offsetX:2})) === JSON.stringify({x:0,y:0,width:200,height:100}) && FE.themeImageRect(100,100,200,100,'contain',{offsetY:-2}).y === 25), 'cover / contain 偏移边界按 App 尺寸裁剪');
  await set('pt-theme', 'dark');
  check(await page(() => !document.querySelector('#preview-kb').classList.contains('theme-image-region') && document.getElementById('th-image-status').textContent.includes('art/unrelated.png')), '切换配色遇到缺图回落颜色，不串用其他目录');
  await set('pt-theme', 'light');
  await send('Page.reload'); await ready();
  check(await page(() => FE.state.themeProfile.light.wholeKeyboardImage === 'art/paper.png' && !document.querySelector('.theme-image-region')), '刷新保留路径，不缓存位图或 Blob URL');
  await page(() => {
    FE.activateTab('tab-symbols');
    FE.importToolbarText(JSON.stringify({type:'foxy.toolbar', toolbars:{main:['many']},
      containers:{many:{trigger:'settings', contents:Array(120).fill('clipboard'), popup:true}}}), '长菜单.json');
  });
  await checkUpperCorners('符号页');
  await set('pt-toolbar-view','container:many');
  check(await page(() => {
    const menu = document.querySelector('#preview-toolbar .kbt-popup'), keyboard = document.getElementById('preview-kb');
    menu.scrollTop = menu.scrollHeight;
    const frame = menu.getBoundingClientRect(), last = menu.lastElementChild.getBoundingClientRect();
    return menu.scrollTop > 0 && frame.bottom <= keyboard.getBoundingClientRect().bottom + 1 && last.bottom <= frame.bottom + 1 &&
      menu.contains(document.elementFromPoint(last.left + last.width / 2, last.top + last.height / 2));
  }), '超长工具栏菜单能滚到最后一项，未被外框或键区遮挡');
  await page(() => { FE.resetToolbarConfig(); FE.activateTab('tab-layout'); window.scrollTo(0,0); });
  for (const width of [1440, 390, 320]) {
    await send('Emulation.setDeviceMetricsOverride', {width,height:850,deviceScaleFactor:1,mobile:width < 600});
    await page(() => { window.scrollTo(0,0); FE.renderPreviewOnly(); }); await sleep(80);
    check(await page(() => document.documentElement.scrollWidth <= innerWidth), width + 'px 无页面横向溢出');
    check(await page(() => {
      const tabs = document.querySelector('[role=tablist]'), bounds = tabs.getBoundingClientRect();
      const preview = document.querySelector('.preview-panel').getBoundingClientRect();
      const buttons = [...tabs.querySelectorAll('[role=tab]')].map(button => button.getBoundingClientRect());
      const gap = parseFloat(getComputedStyle(tabs).columnGap);
      return bounds.top >= preview.bottom && bounds.top - preview.bottom <= 20 && buttons.length === 7 &&
        buttons.slice(1).every((button,index) => Math.abs(button.left - buttons[index].right - gap) < 1 && button.top === buttons[0].top);
    }), width + 'px 七个标签紧邻预览下缘，六处间距一致');
    if (width !== 320) await shot(width === 1440 ? 'desktop' : 'mobile');
  }
  check(!errors.length, '浏览器无脚本错误');
}).then(() => console.log(checks + ' workbench alignment checks passed')).catch(error => { console.error(error); process.exitCode=1; });
