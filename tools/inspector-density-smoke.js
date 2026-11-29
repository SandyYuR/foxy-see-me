'use strict';
const fs=require('fs'),path=require('path');
const fixture={type:'foxy.keyboard-layout',keys:{sample:{ref:'rime.a',label:'A'}},layouts:{default:{sections:[{type:'rows',rows:[[{ref:'sample'},{ref:'sample'}]]}]}}};
let checks=0;
require('./browser-harness').run(async({send,ev,sleep,ready,root,errors})=>{
  const out=path.join(root,'..','audit','inspector-density');fs.mkdirSync(out,{recursive:true});
  async function check(expression,message){if(!await ev(expression))throw Error(message);checks++;console.log('✓ '+message);}
  async function shot(name){const image=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(image.data,'base64'));}
  async function helpers(){await ev(`window.ins=document.getElementById('key-inspector');window.find=selector=>ins.querySelector(selector);
    window.button=(text,host=ins)=>Array.from(host.querySelectorAll('button')).find(node=>node.textContent.trim().startsWith(text));
    window.shown=node=>!!(node&&node.checkVisibility({contentVisibilityAuto:true})&&!node.closest('[hidden]'));
    window.write=(selector,value)=>{let field=find(selector);field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));};
    window.keys=()=>FE.state.profile.layouts.default.sections[0].rows[0];window.first=()=>document.querySelector('#preview-kb .kb-key');`);}
  async function reload(){await send('Page.reload');await sleep(200);await ready();await helpers();await sleep(120);}
  async function key(selector,code){const enter=code==='Enter';await ev(`document.querySelector(${JSON.stringify(selector)}).focus()`);
    for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,code,key:enter?'Enter':' ',windowsVirtualKeyCode:enter?13:32,...(enter&&type==='keyDown'?{text:'\r'}:{})});await sleep(80);}
  async function touch(selector){const point=await ev(`(()=>{let node=document.querySelector(${JSON.stringify(selector)});node.scrollIntoView({block:'nearest'});let box=node.getBoundingClientRect(),x=box.left+box.width/2,y=box.top+box.height/2;return node.contains(document.elementFromPoint(x,y))?{x,y}:null;})()`);
    if(!point)throw Error('触摸目标被遮住：'+selector);
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await sleep(90);}
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await helpers();
  await check(`shown(find('.inspector-empty'))&&ins.querySelectorAll('button').length===1&&!find('details,input,select')&&!find('.inspector-retained')`,'空面板只给选键引导，可操作元素仅关闭按钮');
  await shot('desktop-empty');
  await ev(`FE.applyProfileText(${JSON.stringify(JSON.stringify(fixture))});`);
  await key('#preview-kb .kb-key','Enter');
  await check(`document.activeElement.id==='key-inspector-title'&&find('.inspector-scope').textContent==='仅此位置'`,'用键盘直接打开属性，焦点落在带作用范围的标题');
  await check(`shown(find('[aria-label="按键标签"]'))&&shown(find('[aria-label="按键图标"] .icon-pick-trigger'))&&shown(find('[aria-label="宽度权重"]'))&&shown(find('[data-slot="tap"]'))&&find('[aria-label="按键标签"]').placeholder.includes('A')`,'标签、图标、宽度和点击动作无需展开');
  await check(`!find('.inspector-context').open&&!find('.key-advanced-fields').open&&!find('.key-extra-config').open&&!find('.gesture-more').open&&!shown(find('.key-raw-details textarea'))&&!shown(find('[data-slot="swipe.up"]'))&&find('.inspector-draft-status').textContent===''`,'默认不显示导航、继承说明、附加手势、原始 JSON 或空草稿提示');
  await shot('desktop-selected');
  await key('.key-advanced-fields > summary','Enter');await key('.key-label-operation','Enter');
  await check(`FE.state.editSession.draft.label===null&&find('.key-label-operation').textContent==='恢复继承'&&document.activeElement===find('.key-label-operation')&&!keys()[0].label`,'可在继承设置中明确清空标签，焦点不丢且尚未应用');
  await key('.key-label-operation','Space');
  await check(`!Object.hasOwn(FE.state.editSession.draft,'label')&&find('[aria-label="按键标签"]').placeholder.includes('A')&&!FE.state.editSession.dirty()`,'显式清空可直接恢复继承，不留下多余覆盖');
  await key('.key-advanced-fields > summary','Enter');
  await key('#key-inspector [data-slot="tap"]','Enter');
  await check(`document.activeElement===find('[data-slot="tap"]')&&shown(find('.inline-gesture-body select'))&&!find('.gesture-more').open`,'键盘选择点击动作后焦点保留，编辑器直接可用');
  await key('.gesture-more > summary','Space');await key('[data-slot="swipe.up"]','Enter');
  await check(`find('.gesture-more').open&&find('[data-slot="swipe.up"]').getAttribute('aria-pressed')==='true'&&document.activeElement===find('[data-slot="swipe.up"]')`,'空格展开滑动选项，回车选中上滑且不丢焦点');
  await ev(`write('.inline-gesture-body select','direct');write('.inline-gesture-body .action-editor select','text');`);
  await key('[data-slot="tap"]','Enter');
  await check(`find('.inspector-draft-status').textContent==='手势未完成'&&find('[data-slot="swipe.up"]').getAttribute('aria-pressed')==='true'&&shown(find('.inline-gesture-body .gesture-error'))&&!keys()[0].swipe`,'未完成手势会提示，不会在切换手势时丢失或写入文档');
  await ev(`write('.inline-gesture-body select','inherit');`);
  await key('.key-extra-config > summary','Enter');await key('.key-raw-details > summary','Space');
  await check(`shown(find('.key-raw-details textarea'))&&find('.key-extra-config .popup-section')&&find('.key-extra-config').innerText.includes('状态变体')&&find('.key-extra-config').innerText.includes('按键颜色覆盖')`,'高级配置保留变体、颜色、原始 JSON 与弹出菜单');
  await ev(`write('.key-raw-details textarea','{ unfinished');button('应用').click();`);
  await check(`find('.inspector-errors').textContent.includes('JSON')&&find('.inspector-draft-status').textContent.includes('未应用')&&!keys()[0].label`,'未完成的原始 JSON 明确报错，不会写入布局');
  await ev(`FE.autosaveDraft();let saved=JSON.parse(localStorage.getItem(FE.DRAFT_STORAGE_KEY));delete saved.pendingEdit.ui.contextOpen;let moreIndex=Array.from(FE.state.editorController.editor.el.querySelectorAll('details')).indexOf(find('.gesture-more'));saved.pendingEdit.ui.expanded[moreIndex]=false;localStorage.setItem(FE.DRAFT_STORAGE_KEY,JSON.stringify(saved));FE.state.cacheRestoring=true;`);
  await reload();
  await check(`find('.key-raw-details textarea').value==='{ unfinished'&&shown(find('.key-raw-details textarea'))&&find('.gesture-more').open&&FE.state.editSession.target.location.k===0&&!keys()[0].label`,'旧版属性窗草稿恢复原按键、上滑和原始 JSON，而不提交文本');
  await ev(`button('取消').click();button('放弃并继续',document.querySelector('dialog[open]')).click();first().click();write('[aria-label="按键标签"]','本地草稿');`);
  await key('.inspector-context > summary','Enter');
  await check(`shown(button('编辑共享定义'))&&shown(button('移动、删除'))&&shown(button('下一键'))&&find('.inspector-context').innerText.includes('第 1 段')&&!keys()[0].label`,'位置、共享定义、导航和结构操作只在请求时出现');
  await ev(`button('编辑共享定义').click();`);
  await check(`!!button('继续编辑',document.querySelector('dialog[open]'))&&!!button('放弃并继续',document.querySelector('dialog[open]'))&&!!button('应用并继续',document.querySelector('dialog[open]'))`,'切换去共享定义前仍让用户明确决定草稿');
  await ev(`button('继续编辑',document.querySelector('dialog[open]')).click();`);await sleep(80);await ev(`FE.autosaveDraft()`);await reload();
  await check(`find('.inspector-context').open&&find('[aria-label="按键标签"]').value==='本地草稿'&&find('.inspector-draft-status').textContent.includes('未应用')&&!keys()[0].label`,'刷新保留原位置、已查看的详情与未应用标签');
  await ev(`button('编辑共享定义').click();button('应用并继续',document.querySelector('dialog[open]')).click();`);await sleep(100);
  await check(`keys()[0].label==='本地草稿'&&!keys()[1].label&&FE.state.profile.keys.sample.label==='A'&&find('.inspector-scope').textContent.includes('2 处引用')&&!find('.inspector-context').open`,'局部提交不影响另一引用；进入共享定义后清楚提示两处引用');
  await key('.inspector-context > summary','Enter');
  await check(`shown(button('查看引用位置'))&&find('.inspector-context').innerText.includes('局部覆盖')`,'共享作用范围和查看引用入口可按需展开');
  await ev(`button('取消').click();first().click();write('[aria-label="按键标签"]','暂存内容');FE.clearKeySelection();`);
  await check(`find('.inspector-retained').textContent.includes('1 份草稿')&&keys()[0].label==='本地草稿'`,'暂存后空面板明确提示重选原键恢复');
  await send('Emulation.setDeviceMetricsOverride',{width:320,height:640,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});await ev('FE.renderPreviewOnly();window.scrollTo(0,0)');await sleep(120);
  await check(`getComputedStyle(ins).position!=='fixed'&&!shown(find('h3'))&&shown(find('.inspector-retained'))&&ins.getBoundingClientRect().height<=65&&find('.inspector-close').getBoundingClientRect().height>=44`,'320px 手机空面板仅占一行提示区，保留草稿提示与关闭热区');
  await touch('#preview-kb .kb-key');
  await check(`getComputedStyle(ins).position==='fixed'&&find('[aria-label="按键标签"]').value==='暂存内容'&&shown(find('.inspector-sample'))&&shown(find('.inspector-actions .primary'))`,'手机触摸原键立即恢复草稿；键样和应用操作始终可见');
  await shot('mobile-selected');await touch('.gesture-more > summary');await touch('[data-slot="longPress"]');
  await check(`find('.gesture-more').open&&find('[data-slot="longPress"]').getAttribute('aria-pressed')==='true'&&shown(find('.inline-gesture-body select'))&&find('.gesture-more > summary').getBoundingClientRect().height>=44`,'触摸可展开并编辑长按，折叠入口至少 44px 高');
  await send('Emulation.setDeviceMetricsOverride',{width:320,height:420,deviceScaleFactor:1,mobile:true});await sleep(90);
  await check(`find('.inspector-actions').getBoundingClientRect().bottom<=innerHeight+1&&find('.inspector-body').clientHeight>44&&document.documentElement.scrollWidth<=innerWidth`,'短视口下仍能滚动表单、提交或放弃，无水平溢出');
  await touch('.inspector-actions button:not(.primary)');await ev(`button('放弃并继续',document.querySelector('dialog[open]')).click()`);await sleep(100);
  await check(`!FE.state.editSession&&keys()[0].label==='本地草稿'&&!find('.inspector-retained')&&ins.getBoundingClientRect().height<=44&&document.activeElement===first()`,'手机明确放弃后恢复单行提示，并把焦点送回原键');
  if(errors.length)throw Error(JSON.stringify(errors));
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({checks},null,2));
}).then(()=>console.log(checks+' inspector density checks passed')).catch(error=>{console.error(error.stack);process.exitCode=1;});
