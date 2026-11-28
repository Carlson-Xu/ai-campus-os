'use strict'
const test = require('node:test'), assert = require('node:assert/strict')
const store = require('../miniprogram/core/store'), backup = require('../miniprogram/core/backup'), review = require('../miniprogram/core/review')
function sample(){
  const s=store.initial(), f={id:'f',path:'wxfile://usr/materials/f.pdf',name:'力学.pdf',size:400,createdAt:'now',courseId:'c',taskId:'t'}
  s.files=[f];s.tasks=[{id:'t',title:'阅读',done:false,due:'',minutes:20}];s.settings.reminders=false
  review.add(s,'f',review.signature(f),'第 3 页','动量守恒','e');s.notices=[{id:'n',text:'课堂调整',method:'rules',createdAt:'now',candidates:[],sources:[{id:'ss',kind:'screenshot',name:'通知.png',path:'wxfile://usr/captures/ss.png',size:200}]}];return s
}
test('round trip preserves learning data, not local capabilities or false file links',()=>{
  const s=sample(), text=backup.encode(s);assert.ok(!text.includes('wxfile:'));assert.ok(!text.includes('"path"'))
  const same=backup.restore(text,s), entry=same.excerpts[0];assert.equal(same.settings.reminders,false);assert.deepEqual(same.tasks,s.tasks);assert.equal(same.files[0].path,s.files[0].path);assert.equal(same.files[0].taskId,'');assert.equal(s.files[0].taskId,'t');assert.notEqual(entry.fileId,'f');assert.equal(same.files[1].path,'');assert.equal(same.notices[0].sources[0].path,'');assert.deepEqual(review.entries(same,entry.fileId),[{id:'e',name:'力学.pdf',page:'第 3 页',text:'动量守恒'}]);assert.equal(backup.restore(text,same).files.length,2);assert.equal(backup.encode(same),text)
})
test('unknown format, missing fields, unknown fields, paths, and broken excerpt refs fail before writing',()=>{
  const s=sample(), text=backup.encode(s)
  for(const mutate of [p=>p.version++,p=>delete p.tasks,p=>p.tasks[0].path='/tmp/a',p=>p.files=[],p=>p.notices[0].sources[0].path='../../a',p=>p.excerpts[0].source='?',p=>p.settings.reminders='false',p=>p.tasks.push(p.tasks[0])]){const p=JSON.parse(text);mutate(p);assert.throws(()=>backup.restore(JSON.stringify(p),s))}
  assert.throws(()=>backup.decode('x'));assert.throws(()=>backup.decode(' '.repeat(backup.LIMIT+1)));assert.equal(backup.encode(s),text)
})
test('stale signatures cannot attribute text to a replaced local file',()=>{const s=sample();s.files[0].createdAt='changed';const r=backup.restore(backup.encode(s),store.initial());assert.equal(review.entries(r,r.excerpts[0].fileId)[0].name,'来源无法核验')})
test('optional class periods round-trip and reject invalid or untrusted fields',()=>{const s=sample();s.settings.periods=[{start:'08:00',end:'08:45'},{start:'08:45',end:'09:30'}];const text=backup.encode(s);assert.deepEqual(backup.restore(text,s).settings.periods,s.settings.periods);for(const row of [{start:'08:44',end:'09:30'},{start:'18:00',end:'17:00'},{start:'25:00',end:'26:00'},{start:'09:00',end:'11:00',path:'bad'}]){const p=JSON.parse(text);p.settings.periods[1]=row;assert.throws(()=>backup.decode(JSON.stringify(p)))}})
function page(t){const db=new Map(),ops=[];let def
  global.Page=x=>{def=x};const path=require.resolve('../miniprogram/pages/settings/index');delete require.cache[path];require(path)
  global.wx={env:{USER_DATA_PATH:'wxfile://usr'},getStorageSync:k=>db.has(k)?db.get(k):'',getStorageInfoSync:()=>({keys:[...db.keys()]}),setStorageSync:(k,v)=>db.set(k,v),removeStorageSync:k=>db.delete(k),getFileSystemManager:()=>({unlinkSync:p=>ops.push(p),rmdirSync:p=>ops.push(p)})}
  t.after(()=>{delete global.Page;delete global.wx;delete require.cache[path]});return {db,ops,p:{...def,data:{...def.data},setData(x){Object.assign(this.data,x)}}}
}
test('page only replaces after confirmation and does not persist failed imports',t=>{const {p,db}=page(t), text=backup.encode(sample());let confirm=false;wx.showModal=x=>{x.success({confirm});x.complete()};p.preview(text);assert.equal(db.size,0);confirm=true;p.preview('oops');assert.equal(db.size,0);p.preview(text);assert.equal(store.read().tasks[0].id,'t');p.toggle({detail:{value:true}});assert.equal(store.read().settings.reminders,true)})
test('corrupt raw survives cancellation; explicit reset only cleans own key and fixed paths',t=>{const {p,db,ops}=page(t);db.set('other','keep');db.set(store.KEY,'{broken');p.onShow();assert.equal(p.data.broken,true);p.exportData();assert.equal(p.out,'{broken');let confirm=false;wx.showModal=x=>{x.success({confirm});x.complete()};p.clear();assert.equal(db.get(store.KEY),'{broken');assert.deepEqual(ops,[]);confirm=true;p.clear();assert.equal(p.data.broken,false);assert.deepEqual([...db],[['other','keep']]);assert.deepEqual(ops,['wxfile://usr/campus-export.json','wxfile://usr/materials','wxfile://usr/captures'])})
