'use strict';
const assert = require('node:assert/strict');
global.window = global;
for (const file of ['data','app','toolbar-preview','toolbar-button']) require('../js/' + file + '.js');
const source = {
  type:'foxy.toolbar', version:'future', toolbars:{main:['special','tail'],expanded:['nested'],other:['groupOnly']},
  buttons:{special:{id:'raw',click:{type:'future',payload:[1,2]},icon:' original ',extra:{deep:null}}, tail:{}},
  pins:{tail:'right'}, containers:{nested:{trigger:'activator',contents:['remote']}}, custom:true
};
const text = JSON.stringify(source);
const edit = (existing, id, button, group) => FE.toolbarButtonDocument(source,existing,id,button,group);
const changed = edit('raw','raw',{...source.buttons.special,label:' Edit '});
assert.deepEqual(changed.buttons.special,{...source.buttons.special,label:' Edit '});
assert.equal(changed.buttons.raw, undefined);
assert.deepEqual(changed.containers, source.containers);
assert.equal(changed.version, 'future');
for (const reserved of ['special','raw','tail','schema','activator','remote','groupOnly','nested','']) {
  assert.throws(() => edit(null,reserved,{}));
}
assert.throws(() => edit('raw','renamed',{}));
assert.throws(() => edit('raw','raw',{id:'renamed'}));
assert.throws(() => edit(null,'new',[]));
const added = edit(null,'新增',{click:{type:'app',action:'open_settings',target:'KEYBOARD'}},'main');
assert.deepEqual(added.toolbars.main,['special','新增','tail']);
assert.deepEqual(added.buttons['新增'],{click:{type:'app',action:'open_settings',target:'KEYBOARD'},id:'新增'});
assert.deepEqual(added.toolbars.expanded,source.toolbars.expanded);
const fromArray = {buttons:[{id:'arr',label:'existing',meta:true}],toolbars:{main:['arr'],expanded:['arr']}};
const arrayEdit = FE.toolbarButtonDocument(fromArray,'arr','arr',{text:'new',meta:true},'main');
assert.deepEqual(arrayEdit.buttons,[{id:'arr',text:'new',meta:true}]);
const arrayNew = FE.toolbarButtonDocument(fromArray,null,'new',{},'expanded');
assert.deepEqual(arrayNew.buttons,[fromArray.buttons[0],{id:'new'}]);
assert.deepEqual(arrayNew.toolbars.expanded,['arr','new']);
const blank = FE.toolbarButtonDocument({type:'foxy.toolbar'},null,'first',{},'expanded');
assert.deepEqual(blank.toolbars.expanded,FE.TOOLBAR_DEFAULT.expanded.concat(['first']));
assert.equal(blank.toolbars.main,undefined);
assert.equal(JSON.stringify(source),text);
console.log('工具栏按钮：保真、两种按钮表、ID 冲突、默认与固定位置检查通过。');
