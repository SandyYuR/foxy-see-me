/* Shared desktop inspector / mobile sheet. File operations remain in their tabs. */
(function () {
'use strict';
var FE=window.FE, state=FE.state, h=FE.h, clearEl=FE.clearEl;
if (typeof document === 'undefined' || !document.getElementById('preview-kb')) return;
function $(id) { return document.getElementById(id); }
function refreshPreview() { if(FE.renderPreviewOnly) FE.renderPreviewOnly(); }
// Persist each static page section by its stable content anchor. Inspector,
// recovery-record and per-definition details have their own state and must not
// shift the positions of sections belonging to the document tabs.
var pageSections={};
var sectionDefaults={};
function registerPageSection(key,anchor){
  var node=anchor;
  while(node&&node.tagName!=='DETAILS')node=node.parentNode;
  if(node){pageSections[key]=node;sectionDefaults[key]=node.open;node.setAttribute('data-workspace-section',key);}
}
['preview-panel-title','pt-state-group','pt-theme','op-import','layout-select','json-editor',
 'keys-list','icons-list','actions-list','macros-list','popup-import','popup-preview','popup-keys','popup-json',
 'tb-import','tb-main','tb-expanded','tb-labels','tb-json','th-import','th-validation','th-colors','th-backgrounds','th-keytypes','th-json','sym-import','sym-validation','sym-list','sym-json'
].forEach(function(id){registerPageSection(id,$(id));});
['op-import','popup-import','th-import','tb-import','sym-import'].forEach(function(key){
  if(pageSections[key])pageSections[key].classList.add('module-file-card');
});
registerPageSection('preview-legend',document.querySelector('.preview-legend'));
// A few sections contain only static text or a collection of import controls.
Array.prototype.forEach.call(document.querySelectorAll('.tabpanel details.card'),function(section){
  if(section.getAttribute('data-workspace-section'))return;
  var parent=section.parentNode,insideDetails=false;
  while(parent&&!parent.classList.contains('tabpanel')){if(parent.tagName==='DETAILS')insideDetails=true;parent=parent.parentNode;}
  if(!parent||insideDetails)return;
  var anchor=section.querySelector('[id]');
  if(anchor)registerPageSection(parent.id+':'+anchor.id,anchor);
});
function capturePageSections(){
  var result={};Object.keys(pageSections).forEach(function(key){if(pageSections[key].open!==sectionDefaults[key])result[key]=pageSections[key].open;});return result;
}
function panelFileKind(id) {
  return ({'tab-popup':'popup', 'tab-theme':'theme', 'tab-toolbar':'toolbar', 'tab-symbols':state.symbolKind})[id] || 'layout';
}
FE.renderPageNavigator = function () {
  var select = $('section-jump'), current = $('current-file'), panel = $(state.activeTab || 'tab-layout');
  if (!select || !current || !panel) return;
  var kind = panelFileKind(panel.id), status = $(kind + '-file-status'), editor = fileEditor(kind);
  var present = kind === 'theme' ? state.themeProfile : kind === 'popup' ? state.popupProfile : kind === state.symbolKind ? (state.symbolProfiles || {})[kind] : true;
  var pending = !!(editor.read && editor.read() != null);
  var text = present && status && status.dataset.fileName || '尚未加载文件';
  if (pending) text += ' · 有未应用 JSON 草稿';
  else if (present && status) text += status.dataset.exported === 'true' ? ' · 已生成下载' : ' · 未导出';
  if (current.textContent !== text) current.textContent = text;
  current.title = present && status && status.textContent || text;
  current.classList.toggle('has-draft', pending);
  var jump = $('jump-json-draft');
  if (jump) jump.hidden = !pending;
  var input = $(editor.id), card = input && input.closest && input.closest('details.card');
  if (card) card.classList.toggle('has-json-draft', pending);
  if (select.dataset.page === panel.id) return;
  clearEl(select);
  select.appendChild(h('option', {value:''}, '本页定位…'));
  select.appendChild(h('option', {value:'preview-panel-title'}, '键盘预览'));
  Array.prototype.forEach.call(panel.querySelectorAll('[data-workspace-section]'), function (section) {
    var title = section.querySelector('summary');
    if (title) select.appendChild(h('option', {value:section.getAttribute('data-workspace-section')}, title.textContent.split(/[（—]/)[0].trim()));
  });
  select.dataset.page = panel.id;
  select.value = '';
};
if ($('section-jump')) $('section-jump').addEventListener('change', function () {
  var section = pageSections[this.value];
  this.value = '';
  if (!section) return;
  FE.revealDetails(section);
  var title = section.querySelector('summary');
  if (FE.cancelScrollRestore) FE.cancelScrollRestore();
  if (title && title.focus) title.focus({preventScroll:true});
  if (section.scrollIntoView) section.scrollIntoView({block:'start'});
});
if ($('jump-json-draft')) $('jump-json-draft').addEventListener('click', function () {
  var kind = panelFileKind(state.activeTab);
  FE.leaveKeyEditor(function () {
    if (kind === 'layout' && state.activeTab !== 'tab-layout') FE.activateTab('tab-layout');
    var input = $(fileEditor(kind).id);
    if (!input) return;
    FE.revealDetails(input);
    FE.cancelScrollRestore();
    if (input.scrollIntoView) input.scrollIntoView({block:'center'});
    input.focus();
  });
});
var optionsMenu = $('workspace-options');
if (optionsMenu) {
  document.addEventListener('pointerdown', function (event) { if (optionsMenu.open && !optionsMenu.contains(event.target)) optionsMenu.open = false; });
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || !optionsMenu.open || !optionsMenu.contains(event.target)) return;
    optionsMenu.open = false; optionsMenu.querySelector('summary').focus(); event.preventDefault();
  });
}
var measurePending=false;
function measureInspector(){
  measurePending=false;
  var preview=document.querySelector('.preview-panel'), workspace=$('editing-workspace');
  if(!preview||!workspace)return;
  var height=preview.getBoundingClientRect().height;
  if(height>0)workspace.style.setProperty('--inspector-height',height+'px');
}
FE.scheduleInspectorMeasure=function(){
  if(measurePending)return;measurePending=true;
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(measureInspector);else measureInspector();
};
function inspectorHeading(host,scope){
  var heading=h('h3',{id:'key-inspector-title',tabindex:'-1'},'按键属性');
  if(scope)heading.appendChild(h('span',{class:'inspector-scope'},scope));
  host.appendChild(h('div',{class:'inspector-heading'},heading,h('button',{type:'button',class:'inspector-close','aria-label':'关闭按键属性',onclick:function(){
    FE.leaveKeyEditor(function(){state.inspectorOpen=false;showEmptyInspector();FE.autosaveDraft();});
  }},'×')));
  return heading;
}
function showEmptyInspector(){
  var host=$('key-inspector'), workspace=$('editing-workspace');
  if(!host)return;
  clearEl(host);host.hidden=state.inspectorOpen===false;
  host.classList.add('is-empty');
  if(workspace)workspace.classList.toggle('has-inspector',!host.hidden);
  document.body.classList.remove('inspector-open');
  if(host.hidden)return;
  inspectorHeading(host);
  var count=(state.suspendedEdits||[]).length;
  host.appendChild(h('div',{class:'inspector-empty',role:'status'},
    h('span',{class:'inspector-empty-mark','aria-hidden':'true'},'⌨︎'),
    h('span',null,'选择预览中的按键，开始编辑。'),
    count?h('span',{class:'inspector-retained'},'已保留 '+count+' 份草稿，重选原按键可继续编辑。'):null));
  FE.scheduleInspectorMeasure();
}
function draftIdentity(saved){return FE.stableJson({file:saved.fileName,target:saved.target});}
function saveSuspended(controller){
  var valid=controller.editor.flush(),s=controller.editor.session;
  if(!s.dirty()&&valid)return;
  var saved=FE.serializeEditSession();if(!saved)return;
  var key=draftIdentity(saved);
  state.suspendedEdits=(state.suspendedEdits||[]).filter(function(d){return draftIdentity(d)!==key;});
  state.suspendedEdits.push(FE.deepClone(saved));
}
function closeEditor(options) {
  options=options||{};
  var controller=state.editorController;
  if(options.preserve&&controller)saveSuspended(controller);
  if(FE.closeActiveColorPicker)FE.closeActiveColorPicker();
  state.editorController=null; state.editSession=null;
  state.sel=null;
  showEmptyInspector();
  if(options.refresh!==false)refreshPreview();
  FE.autosaveDraft();
  if(controller && !options.preserve && controller.previewTarget && state.compiled &&
      state.compiled.resolvedName === controller.previewTarget.layoutName && !!state.compiled.split === controller.previewTarget.split) {
    var target=$(FE.previewKeyId(controller.previewTarget.location));
    if(target && target.focus) target.focus({preventScroll:true});
  }
  if (controller && controller.listOrigin && typeof requestAnimationFrame === 'function') {
    var origin = controller.listOrigin, name = controller.editor.session.name;
    requestAnimationFrame(function() {
      if (state.editorController || state.activeTab !== origin.tab) return;
      if (FE.cancelScrollRestore) FE.cancelScrollRestore();
      if (typeof window.scrollTo === 'function') window.scrollTo(0, origin.scrollY);
      var rows = document.querySelectorAll('#keys-list .def-row-click');
      Array.prototype.some.call(rows, function(row) {
        var label = row.querySelector('.def-name');
        if (!label || label.textContent !== name) return false;
        if (row.focus) row.focus({preventScroll: true});
        return true;
      });
    });
  }
}
FE.suspendKeyEditor=function(){closeEditor({preserve:true,refresh:false});};
FE.clearKeySelection=function(){closeEditor({preserve:true});};
FE.reconcileInspectorSelection=function(){
  var c=state.editorController;if(!c||c.committing||state.cacheRestoring)return;
  var t=c.editor.session.target;
  if(t.mode==='definition')return;
  var sel=state.sel;
  var compiled=FE.compileLayout(state.profile,state.layoutName,{status:state.status,split:state.splitMode,validation:state.validation});
  if(!sel||sel.s!==t.location.s||sel.r!==t.location.r||sel.k!==t.location.k||compiled.split!==t.split||compiled.resolvedName!==t.layoutName)
    FE.suspendKeyEditor();
};
FE.leaveKeyEditor=function(next) {
  var c=state.editorController;
  if(!c || c.committing) { next(); return true; }
  c.hasInvalidGesture=!c.editor.flush();
  if(!c.editor.session.dirty() && !c.hasInvalidGesture) { closeEditor(); next(); return true; }
  if(c.confirming) return false;
  c.confirming=true;
  var modal=FE.openModal({title:'处理未应用的修改',onClose:function(){c.confirming=false;}});
  modal.body.appendChild(h('p',null,'当前按键有未应用的修改。请选择如何继续。'));
  modal.toolbar.appendChild(h('button',{type:'button',onclick:function(){modal.close();}},'继续编辑'));
  modal.toolbar.appendChild(h('button',{type:'button',onclick:function(){modal.close();closeEditor();next();}},'放弃并继续'));
  modal.toolbar.appendChild(h('button',{type:'button',class:'primary',onclick:function(){
    if(c.apply()) {modal.close();closeEditor();next();}
  }},'应用并继续'));
  return false;
};
function keyLocationLabel(location) {
  return location.r==null?'网格键 '+(location.k+1):'第 '+(location.r+1)+' 行 · 第 '+(location.k+1)+' 键';
}
FE.openKeyInspector=function(opts) {
  var host=$('key-inspector');
  if(!host) return FE.openKeyDialog(opts);
  FE.leaveKeyEditor(function(){ mount(opts); });
};
FE.openStructureKeyDialog=function(opts){
  FE.leaveKeyEditor(function(){
    var target=Object.assign({layoutName:state.layoutName,split:state.splitMode},opts);
    var keys=FE.sessionContainer(state.profile,target);
    if(keys&&keys[target.location.k]){
      state.sel=FE.deepClone(target.location);refreshPreview();
      FE.openKeyDialog(Object.assign({},target,{placement:keys[target.location.k]}));
    }
  });
};
function mount(opts) {
  var host=$('key-inspector'), workspace=$('editing-workspace');
  clearEl(host); host.hidden=false;host.classList.remove('is-empty');state.inspectorOpen=true;
  if(workspace) workspace.classList.add('has-inspector');
  document.body.classList.add('inspector-open');
  opts=Object.assign({},opts);
  var visible=opts.mode==='placement'&&state.compiled&&state.compiled.resolvedName===opts.layoutName&&state.compiled.split===opts.split;
  if(!visible){
    if(opts.layoutName) state.layoutName=opts.layoutName;
    if(opts.split!=null && state.splitMode!==opts.split) FE.setSplitMode(opts.split);
  }
  if(opts.location) state.sel=FE.deepClone(opts.location);
  // Always read the committed placement after a pending editor has applied.
  var target={mode:opts.mode,layoutName:opts.layoutName||state.layoutName,split:opts.split==null?state.splitMode:opts.split,location:opts.location};
  if(opts.mode==='placement') {
    var container=FE.sessionContainer(state.profile,target);
    if(!container || !container[opts.location.k]) {closeEditor();return;}
    opts.placement=container[opts.location.k]; opts.grid=opts.location.r==null;
  }
  if(!opts.pendingDraft){
    var identity=draftIdentity({fileName:state.fileName,target:{mode:opts.mode,name:opts.name||null,layoutName:target.layoutName,split:target.split,location:FE.deepClone(opts.location||null),grid:!!opts.grid}});
    var index=(state.suspendedEdits||[]).findIndex(function(d){return draftIdentity(d)===identity;});
    if(index>=0){
      var saved=state.suspendedEdits[index],current=opts.mode==='definition'?(state.profile.keys||{})[opts.name]:opts.placement;
      if(FE.stableJson(current)===FE.stableJson(saved.original)){
        opts.pendingDraft=saved.draft;opts.pendingName=saved.name;opts.pendingUi=saved.ui;state.suspendedEdits.splice(index,1);
      }
    }
  }
  var shared=opts.mode==='definition', usage=shared?FE.countKeyUsage(opts.name):null;
  var heading=inspectorHeading(host,shared?'共享定义 · '+usage.count+' 处引用':'仅此位置');
  var context=h('details',{class:'inspector-context',open:opts.pendingUi&&opts.pendingUi.contextOpen},
    h('summary',null,shared?'引用详情':'位置与操作',h('span',{class:'inspector-context-meta'},shared?opts.name:keyLocationLabel(opts.location))));
  var status=h('span',{class:'inspector-draft-status',role:'status'});
  var body=h('div',{class:'inspector-body'}), toolbar=h('div',{class:'inspector-actions'});
  var errors=h('div',{class:'inspector-errors status error',role:'alert'});
  var sample = h('div', {class: 'inspector-sample'},
    h('div', {class: 'inspector-sample-key'}), h('span', null, '当前键预览'));
  body.appendChild(context);toolbar.appendChild(status);
  host.append(sample,body,errors,toolbar);
  var c={committing:false,confirming:false,previewTarget:opts.mode==='placement'?target:null,hasInvalidGesture:false};
  if (opts.fromDefinitionList) c.listOrigin = {tab: state.activeTab, scrollY: window.scrollY || 0};
  var previewTimer=null;
  function changed(session,incompleteGesture) {
    if(state.editorController!==c)return;
    state.editSession=session;
    c.hasInvalidGesture=!!incompleteGesture;
    var message=incompleteGesture?'手势未完成':session.dirty()?'草稿未应用':'';
    if(status.textContent!==message)status.textContent=message;
    if(state.editorController===c)FE.autosaveDraft();
    if(previewTimer) clearTimeout(previewTimer);
    previewTimer=setTimeout(function(){previewTimer=null;if(state.editorController===c){refreshPreview();FE.autosaveDraft();}},100);
  }
  c.editor=FE.buildKeyEditor(Object.assign({},opts,{
    surface:{body:body,toolbar:toolbar,context:context,close:closeEditor,requestClose:function(){FE.leaveKeyEditor(function(){});},leaveThen:FE.leaveKeyEditor},
    onDraftChange:changed
  }));
  if(!c.editor) {closeEditor();return;}
  state.editorController=c; state.editSession=c.editor.session;
  if(opts.pendingUi)c.editor.restore(opts.pendingUi);
  c.apply=function(){
    c.committing=true;
    var result;
    try {result=c.editor.apply();} finally {c.committing=false;}
    c.hasInvalidGesture=!result.ok;
    errors.textContent=result.ok?'':result.errors.join('；');
    return result.ok;
  };
  var defName=opts.mode==='definition'?opts.name:opts.placement&&opts.placement.ref;
  if(shared) {
    context.appendChild(h('div',{class:'inspector-context-note'},'修改会更新引用此定义的按键；已有局部覆盖的字段不变。'));
    context.appendChild(h('button',{type:'button',class:'mini-button',onclick:function(){
      FE.showUsageDialog('共享定义 '+opts.name,usage);
    }},'查看引用位置'));
  } else {
    context.appendChild(h('div',{class:'inspector-context-note'},target.layoutName+' › '+(target.split?'分体':'常规')+' › 第 '+(target.location.s+1)+' 段'));
    if(defName && state.profile.keys && state.profile.keys[defName]) {
      var count=FE.countKeyUsage(defName).count;
      context.appendChild(h('button',{type:'button',class:'mini-button',onclick:function(){FE.openKeyInspector({mode:'definition',name:defName});}},'编辑共享定义 '+defName+'（'+count+' 处引用）'));
    }
    var nav=h('div',{class:'inspector-key-nav'});
    [-1,1].forEach(function(delta){nav.appendChild(h('button',{type:'button',class:'mini-button',onclick:function(){
      var compiled=FE.compileLayout(state.profile,target.layoutName,{split:target.split,noVariants:true,status:state.status});
      var items=[];FE.eachCompiledKey(compiled,function(item){if(item)items.push(item);});
      var current=items.findIndex(function(item){return item.s===target.location.s&&item.r===target.location.r&&item.k===target.location.k;});
      var item=items[current+delta];
      if(current>=0&&item)FE.openKeyInspector({mode:'placement',layoutName:target.layoutName,split:target.split,location:{s:item.s,r:item.r,k:item.k}});
    }},delta<0?'← 上一键':'下一键 →'));});
    context.appendChild(nav);
    context.appendChild(h('button',{type:'button',class:'mini-button',onclick:function(){
      var t=c.editor.session.target;
      FE.leaveKeyEditor(function(){
        var keys=FE.sessionContainer(state.profile,t);
        if(keys&&keys[t.location.k])FE.openKeyDialog(Object.assign({},t,{placement:keys[t.location.k]}));
      });
    }},'移动、删除或另存为定义…'));
  }
  toolbar.appendChild(h('button',{type:'button',onclick:function(){FE.leaveKeyEditor(function(){});}},'取消'));
  toolbar.appendChild(h('button',{type:'button',class:'primary',onclick:function(){if(c.apply())closeEditor();}},'应用'));
  changed(c.editor.session,c.hasInvalidGesture);refreshPreview();
  FE.scheduleInspectorMeasure();
  if (opts.fromDefinitionList && heading.scrollIntoView) {
    var rect = heading.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > window.innerHeight) {
      if (FE.cancelScrollRestore) FE.cancelScrollRestore();
      heading.scrollIntoView({block: 'start'});
    }
  }
  if(heading.focus)heading.focus({preventScroll:true});
}

FE.refreshInspectorSample = function() {
  var controller = state.editorController;
  var host = $('key-inspector'), sample = host && host.querySelector('.inspector-sample-key');
  if (!controller || !sample) return;
  if (typeof window.matchMedia !== 'function' || !window.matchMedia('(max-width: 980px)').matches) {
    clearEl(sample); return;
  }
  var session = controller.editor.session;
  if (FE.renderKeySample) FE.renderKeySample(sample, session.draft, session.profile());
};
function fileEditor(kind) {
  if (kind === 'layout') return {id: 'json-editor', read: function() {return state.jsonDirty ? $('json-editor').value : null;}, apply: FE.applyProfileText};
  if (kind === 'popup') return {id: 'popup-json', read: FE.readPopupJsonDraft, apply: FE.loadPopupProfileText};
  if (kind === 'theme') return {id: 'th-json', read: FE.readThemeJsonDraft, apply: FE.loadThemeProfileText};
  if (kind === 'toolbar') return {id: 'tb-json', read: FE.readToolbarJsonDraft, apply: FE.applyToolbarJson};
  return {id: 'sym-json', read: function() {return kind === state.symbolKind && FE.readSymbolJsonDraft ? FE.readSymbolJsonDraft() : null;},
    apply: function(text) {return FE.loadSymbolProfileText(text, kind);}};
}
function fileData() {
  var data=[['layout',state.fileName,FE.serializeProfile(state.profile,state.includeType),'layout-file-status']];
  if(state.popupProfile)data.push(['popup',state.popupFileName,JSON.stringify(state.popupProfile),'popup-file-status']);
  if(state.themeProfile)data.push(['theme',state.themeFileName,JSON.stringify(state.themeProfile),'theme-file-status']);
  if(FE.exportToolbarText)data.push(['toolbar',(state.folderToolbar||{}).name||'toolbar.json',FE.exportToolbarText(),'toolbar-file-status']);
  Object.keys(state.symbolProfiles||{}).forEach(function(kind){data.push([kind,(state.symbolFileNames||{})[kind]||kind+'.json',JSON.stringify(state.symbolProfiles[kind]),kind+'-file-status']);});
  return data;
}
FE.renderSaveStatus=function(){
  var banner=$('draft-save-status');
  if(banner){var savedText=state.saveStatus==='error'?'草稿保存失败，请导出备份':state.saveStatus==='saved'?'草稿已暂存':'';
    if(banner.textContent!==savedText)banner.textContent=savedText;
    banner.title=state.saveStatus==='saved'?'仅保存在此浏览器，尚不等于下载文件。':banner.textContent;
    banner.classList.toggle('error',state.saveStatus==='error');}
  fileData().forEach(function(item){
    var element=$(item[3]);
    if(!element){
      var parent=$(item[0]==='popup'?'popup-status':item[0]==='theme'?'th-status':item[0]==='toolbar'?'tb-status':'sym-status');
      if(parent&&parent.parentNode){element=h('div',{id:item[3],class:'file-save-status'});parent.parentNode.insertBefore(element,parent);}
    }
    if (element) {
      element.hidden = !!$('current-file');
      element.dataset.fileName = item[1];
      element.dataset.exported = String(state.exportBaselines[item[0]] === item[2]);
      var editor = fileEditor(item[0]);
      var pending = editor.id === 'sym-json' && FE.readSymbolJsonDraft
        ? FE.readSymbolJsonDraft(item[0]) !== null : editor.read && editor.read() !== null;
      element.textContent = item[1] + ' · ' + (pending ? '有未应用 JSON 草稿 · 已应用内容：' : '') +
        (state.exportBaselines[item[0]]===item[2]?'与最近生成的下载一致':'修改尚未导出');
    }
  });
  FE.renderPageNavigator();
};
FE.noteFileExport=function(kind){
  fileData().forEach(function(item){if(item[0]===kind)state.exportBaselines[kind]=item[2];});
  FE.autosaveDraft();
};
FE.guardFileExport=function(kind,next){
  FE.leaveKeyEditor(function(){
    var editor = fileEditor(kind);
    if(!editor.read || editor.read() === null){next();return;}
    var m=FE.openModal({title:'JSON 文本尚未应用'});
    m.body.appendChild(h('p',null,'此文件有尚未应用的 JSON。请先应用，或明确选择导出已应用内容。'));
    var error = h('div', {class: 'status error', role: 'alert'});
    m.body.appendChild(error);
    m.toolbar.appendChild(h('button',{type:'button',onclick:function(){
      m.close();
      var input = $(editor.id), node = input;
      while (node && node !== document.body) {if (node.tagName === 'DETAILS') node.open = true; node = node.parentNode;}
      if (FE.cancelScrollRestore) FE.cancelScrollRestore();
      if (input.scrollIntoView) input.scrollIntoView({block: 'center'});
      input.focus();
    }},'返回 JSON'));
    m.toolbar.appendChild(h('button',{type:'button',onclick:function(){m.close();next();}},'导出已应用内容'));
    m.toolbar.appendChild(h('button',{type:'button',class:'primary',onclick:function(){
      if(editor.apply($(editor.id).value)){m.close();next();}
      else error.textContent = 'JSON 尚未应用，未生成下载。请返回 JSON 修正后重试。';
    }},'应用 JSON 并导出'));
  });
};
FE.guardLayoutExport=function(next){FE.guardFileExport('layout',next);};
FE.previewGridDrop=function(si,gi,target){
  Array.prototype.forEach.call(document.querySelectorAll('.grid-drop-preview'),function(e){e.remove();});
  if(!target||!target.el)return;
  var plan=FE.planGridDrop(FE.curSections()[si],gi,target),grid=target.el.parentNode;
  var dimensions=FE.gridDims(FE.curSections()[si]);
  (plan.rectangles||[]).forEach(function(r){if(!r)return;
    var mark=h('div',{class:'grid-drop-preview'+(plan.ok?'':' invalid'),'aria-hidden':'true'});
    mark.style.gridColumn=(r.column+1)+' / span '+Math.max(1,Math.min(r.columnSpan,dimensions.columns-r.column));
    mark.style.gridRow=(r.row+1)+' / span '+Math.max(1,Math.min(r.rowSpan,dimensions.rows-r.row));
    grid.appendChild(mark);
  });
};
// Guard controls before their existing handlers mutate context or open a file.
document.addEventListener('click',function(e){
  if(!state.editorController)return;
  var target=e.target;
  while(target&&target!==document.body){
    if(target.id==='key-inspector'||target.tagName==='DIALOG')return;
    var id=target.id||'';
    if(/^(op-import|op-load-example|op-folder-load|op-folder-complete|popup-import|popup-load-example|th-import|th-load-example|sym-import|sym-load-example|json-apply)$/.test(id)){
      e.preventDefault();e.stopImmediatePropagation();
      FE.leaveKeyEditor(function(){target.click();});return;
    }
    target=target.parentNode;
  }
},true);
// Changing preview modes clears selection, never the open panel shell.
// DOM focus moving into an input or a checkbox is not a selection change.
document.addEventListener('click',function(e){
  if(!state.editorController)return;
  var node=e.target;
  if(node&&(node.id==='preview-kb'||node.classList&&node.classList.contains('preview-stage')))FE.clearKeySelection();
});
// Escape closes only the active editor, never stealing Escape from a child dialog.
document.addEventListener('keydown',function(e){
  if(e.key==='Escape'&&state.editorController&&!document.querySelector('dialog[open]')){e.preventDefault();FE.leaveKeyEditor(function(){});}
});
// Cache UI context independently from exported Foxy documents. Versioned and
// keyed by this origin/file URL's localStorage; no network storage is involved.
FE.captureWorkspace=function(){
  return {version:3,activeTab:state.activeTab,status:state.status,statusSample:state.statusSample,
    inspectorOpen:state.inspectorOpen,suspendedEdits:state.suspendedEdits,
    popupSchema:state.popupSchema,popupSelKey:state.popupSelKey,symbolKind:state.symbolKind,
    forms:state.recoveredForms,
    dialogs:Array.prototype.filter.call(document.querySelectorAll('dialog[open]'),function(d){return d.querySelector('input,textarea,select');}).map(function(d){
      var snap=d.__draftSnapshot?d.__draftSnapshot():{kind:'form',fields:FE.readEditorFields(d)};
      snap.title=(d.querySelector('h3')||{}).textContent||'编辑窗口';return snap;
    }),
    auxiliaryJson:{popup:FE.readPopupJsonDraft?FE.readPopupJsonDraft():null,toolbar:state.toolbarJsonDraft,
      theme:FE.readThemeJsonDraft?FE.readThemeJsonDraft():null,symbol:FE.readSymbolJsonDraft?FE.readSymbolJsonDraft():null,
      symbols:FE.readSymbolJsonDrafts?FE.readSymbolJsonDrafts():null},
    sectionOpen:capturePageSections(),
    scrollY:typeof window.scrollY==='number'?window.scrollY:0};
};
function persist(){if(!state.cacheRestoring)FE.autosaveDraft();}
document.addEventListener('input',persist);
document.addEventListener('change',persist);
document.addEventListener('toggle',persist,true);
document.addEventListener('click',function(){setTimeout(persist,0);});
window.addEventListener('pagehide',persist);
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='hidden')persist();});
function showRecoveredForms(){
  var host=$('draft-recovery');if(!host||!state.recoveredForms.length)return;
  host.hidden=false;clearEl(host);
  host.appendChild(h('p',null,'已保留上次高级窗口的输入。以下内容尚未应用，可复制回对应编辑器。'));
  state.recoveredForms.forEach(function(form){
    var box=h('details',{},h('summary',null,form.title||'编辑窗口'));
    var text=(form.fields||[]).map(function(f){return f.type==='checkbox'?String(f.checked):f.value;}).filter(function(v){return v!=null&&v!=='';}).join('\n');
    box.appendChild(h('textarea',{class:'json-editor small',rows:4,value:text,'aria-label':form.title||'恢复的输入',readonly:true}));host.appendChild(box);
  });
  host.appendChild(h('button',{type:'button',onclick:function(){state.recoveredForms=[];clearEl(host);host.hidden=true;persist();}},'已处理这些恢复记录'));
}
// Persist immediately on pagehide: input text is captured even before change/blur.
function recovery(){
  var saved=state.recoveredEdit,w=state.recoveredWorkspace;
  state.cacheRestoring=true;
  try {
    if(w&&(w.version===1||w.version===2||w.version===3)){
      state.inspectorOpen=w.inspectorOpen!==false;
      state.suspendedEdits=Array.isArray(w.suspendedEdits)?w.suspendedEdits:[];
      if(w.status)state.status=w.status;
      if(typeof w.statusSample==='string')state.statusSample=w.statusSample;
      if(typeof state.status.schemaName!=='string')state.status.schemaName=state.statusSample;
      if($('pt-schema-id'))$('pt-schema-id').value=state.status.schemaId||'';
      [['pt-shift','shift'],['pt-composing','composing'],['pt-ascii','ascii_mode'],['pt-disabled','disabled']].forEach(function(pair){if($(pair[0]))$(pair[0]).checked=!!state.status[pair[1]];});
      ['CTRL','ALT','META'].forEach(function(modifier){var el=$('pt-'+modifier.toLowerCase());if(el)el.checked=!!(state.status.modifiers&&state.status.modifiers[modifier]);});
      if($('pt-status-text'))$('pt-status-text').value=state.statusSample;
      if(w.popupSchema)state.popupSchema=w.popupSchema;
      if(w.popupSelKey)state.popupSelKey=w.popupSelKey;
      if(w.symbolKind)state.symbolKind=w.symbolKind;
      state.recoveredForms=Array.isArray(w.forms)?w.forms:[];
      if(w.activeTab&&$(w.activeTab))FE.activateTab(w.activeTab);
      FE.renderAll();
      var aux=w.auxiliaryJson||{};
      state.toolbarJsonDraft=typeof aux.toolbar==='string'?aux.toolbar:null;
      if(FE.renderToolbarTab)FE.renderToolbarTab();
      if(FE.restorePopupJsonDraft)FE.restorePopupJsonDraft(aux.popup);
      if(FE.restoreThemeJsonDraft)FE.restoreThemeJsonDraft(aux.theme);
      if(FE.restoreSymbolJsonDrafts&&FE.isPlainObject(aux.symbols))FE.restoreSymbolJsonDrafts(aux.symbols);
      else if(FE.restoreSymbolJsonDraft)FE.restoreSymbolJsonDraft(aux.symbol);
    }
    if(state.recoveredJson!=null){$('json-editor').value=state.recoveredJson;state.jsonDirty=true;state.recoveredJson=null;}
    if(saved){
      var t=saved.target,original=t&&t.mode==='definition'?(state.profile.keys||{})[t.name]:t?(FE.sessionContainer(state.profile,t)||[])[t.location.k]:null;
      if(saved.version===1&&saved.fileName===state.fileName&&FE.stableJson(original)===FE.stableJson(saved.original)){
        state.recoveredEdit=null;
        mount(Object.assign({},t,{pendingDraft:saved.draft,pendingName:saved.name,pendingUi:saved.ui}));
      }else{
        var host=$('draft-recovery');if(host){host.hidden=false;host.textContent='已保留旧按键草稿，但原位置已改变，未自动覆盖。';}
      }
    }
    // Version 1 stored one positional array across the entire page. The changing
    // inspector made that array ambiguous; retain the documents/drafts but let
    // page sections use their HTML defaults when migrating that old cache.
    if(w&&(w.version===2||w.version===3)&&FE.isPlainObject(w.sectionOpen))Object.keys(pageSections).forEach(function(key){
      var open=w.sectionOpen[key];
      if(w.version===2&&open===true&&pageSections[key].classList.contains('card')&&!sectionDefaults[key])return;
      if(typeof open==='boolean')pageSections[key].open=open;
    });
    if(w&&Array.isArray(w.dialogs))w.dialogs.forEach(function(saved){
      var restored=false;
      if(saved.kind==='key-variant'&&state.editorController)restored=state.editorController.editor.restoreVariant(saved);
      if(saved.kind==='popup-candidate'&&FE.restorePopupCandidate)restored=FE.restorePopupCandidate(saved);
      if(!restored)state.recoveredForms.push(saved);
    });
    showRecoveredForms();
    if(!state.editorController)showEmptyInspector();
    if(w&&w.scrollY&&typeof window.scrollTo==='function')requestAnimationFrame(function(){window.scrollTo(0,w.scrollY);});
  }catch(e){var host=$('draft-recovery');if(host){host.hidden=false;host.textContent='部分编辑状态无法恢复，原草稿仍保留在浏览器缓存中。';}return;}
  finally{state.cacheRestoring=false;}
  state.recoveredWorkspace=null;
  persist();
}
FE.restoreWorkspace=recovery;
if(typeof ResizeObserver==='function'){
  var observer=new ResizeObserver(FE.scheduleInspectorMeasure);
  var preview=document.querySelector('.preview-panel');if(preview)observer.observe(preview);
}
window.addEventListener('resize',FE.scheduleInspectorMeasure);
recovery();
})();
