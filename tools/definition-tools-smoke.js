'use strict';
const {run} = require('./browser-harness');
let checks = 0;
function ok(value, message) { if (!value) throw Error(message); checks++; console.log('✓ '+message); }
run(async ({ev,send,sleep,errors}) => {
  const key = async (name,code) => {
    for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key:name,code:name,windowsVirtualKeyCode:code,...(type==='keyDown' && name==='Enter' ? {text:'\r',unmodifiedText:'\r'} : {})});
  };
  for (const mobile of [false,true]) {
    const device = mobile ? 'phone' : 'desktop';
    await send('Emulation.setDeviceMetricsOverride',{width:mobile?390:1440,height:mobile?844:900,deviceScaleFactor:1,mobile});
    await send('Emulation.setTouchEmulationEnabled',{enabled:mobile});
    const press = async selector => {
      const point = await ev(`(()=>{const node=document.querySelector(${JSON.stringify(selector)});node.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});const box=node.getBoundingClientRect(),x=box.left+box.width/2,y=box.top+box.height/2;return node.contains(document.elementFromPoint(x,y))?{x,y}:null;})()`);
      if (!point) throw Error('Control not reachable: '+selector);
      if (mobile) { await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]}); await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await sleep(130); }
      else { await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point}); await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point}); }
    };
    const openCard = async anchor => {
      const selector = `details.card:has(#${anchor}) > summary`;
      if (!await ev(`document.getElementById(${JSON.stringify(anchor)}).closest('details.card').open`)) await press(selector);
    };
    for (const section of ['keys','actions','macros']) {
      const name = 'audit.'+device+'.'+section;
      await ev(`FE.activateTab('tab-${section === 'keys' ? 'keys' : 'actions'}');`);
      await openCard(section+'-create');
      const element = suffix => `document.getElementById('${section}-${suffix}')`;
      const trigger=element('create'), input=element('new'), search=element('filter'), fields=element('create-fields');
      ok(await ev(`${fields}.hidden && ${trigger}.getAttribute('aria-expanded')==='false' && Math.abs(${search}.getBoundingClientRect().top-${trigger}.getBoundingClientRect().top)<7 && ${search}.getBoundingClientRect().width>100`),device+' '+section+' 首行只有搜索组和新建命令');
      await press('#'+section+'-filter'); await send('Input.insertText',{text:'no-match.auditing'}); await key('Enter',13);
      ok(await ev(`!${element('filter-clear')}.hidden && !${element('list')}.querySelector('.def-item')`),device+' '+section+' 即时筛选、回车有效');
      await press('#'+section+'-filter-clear');
      ok(await ev(`${search}.value==='' && ${element('filter-clear')}.hidden && document.activeElement===${search}`),device+' '+section+' 清除恢复焦点');
      await send('Input.insertText',{text:'nonmatching-filter'});
      if (mobile) await press('#'+section+'-create');
      else { await ev(`${trigger}.focus()`); await key('Enter',13); }
      ok(await ev(`!${fields}.hidden && ${trigger}.getAttribute('aria-expanded')==='true' && document.activeElement===${input}`),device+' '+section+' 新建自动聚焦名称');
      await send('Input.insertText',{text:'discarded'});
      if (mobile) await press('#'+section+'-create'); else await key('Escape',27);
      ok(await ev(`${fields}.hidden && ${input}.value==='' && ${search}.value==='nonmatching-filter' && !FE.state.profile.${section}.discarded`),device+' '+section+' 取消不改文档或筛选');
      await press('#'+section+'-create'); await send('Input.insertText',{text:name});
      if (mobile) await press('#'+section+'-add'); else await key('Enter',13);
      await sleep(80);
      ok(await ev(`(()=>{const row=${element('list')}.querySelector('.flash-hold'),focus=row?.matches('details')?row.querySelector('summary'):row,box=focus?.getBoundingClientRect();return !!FE.state.profile.${section}[${JSON.stringify(name)}] && ${fields}.hidden && !${search}.value && document.activeElement===focus && box?.bottom>0 && box?.top<innerHeight && (!row.matches('details') || row.open);})()`),device+' '+section+' 清除旧筛选并展开、定位及聚焦新条目');
    }
    await ev("FE.activateTab('tab-keys')"); await openCard('icons-add'); await press('#icons-add');
    ok(await ev("!!document.querySelector('dialog[open] textarea') && !document.getElementById('icons-new')"),device+' 图标只在图形弹窗内命名');
    const icon = 'audit.'+device+'.icon';
    await press('dialog[open] input[type=text]'); await send('Input.insertText',{text:icon});
    await press('dialog[open] textarea'); await send('Input.insertText',{text:'<svg viewBox="0 0 24 24"><path d="M2 2"/></svg>'});
    await press('dialog[open] .dialog-toolbar .primary'); await sleep(80);
    ok(await ev(`!document.querySelector('dialog[open]') && !!FE.state.profile.icons[${JSON.stringify(icon)}] && document.activeElement.matches('#icons-list .flash-hold') && document.documentElement.scrollWidth<=document.documentElement.clientWidth`),device+' 新图标保存并聚焦、页面不溢出');
  }
  ok(errors.length===0,'浏览器无未处理异常');
}).then(()=>console.log(checks+' definition command checks passed')).catch(error=>{ console.error(error.stack); process.exitCode=1; });
