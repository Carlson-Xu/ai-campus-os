'use strict'
const {test} = require('node:test'), assert = require('node:assert/strict')
const store = require('../miniprogram/core/store'), backup = require('../miniprogram/core/backup'), {signature} = require('../miniprogram/core/review')
const cloud = require('../miniprogram/pages/sync/snapshot'), {safePacket} = require('../cloudfunctions/campusSync/service')
function fixture() {
  const s=store.initial(), f={id:'f',name:'本机专属资料.pdf',path:'wxfile://usr/private/f.pdf',createdAt:'yesterday'}, sourceKey=signature(f)
  s.files=[f];s.excerpts=[{id:'e',fileId:'f',sourceKey,page:'第八页',text:'原文摘录不可上传'}]
  s.reminders=[{id:'r',title:'私人计划',date:'2028-02-29',time:'20:00',status:'done',fileId:'f',sourceKey,excerptId:'e',page:'第八页',quote:'不可上传',createdAt:'2026-01-01T00:00:00.000Z'}]
  s.tasks=[{id:'t',title:'查课表',done:false,due:'',kind:'reminder'}]
  s.notices=[{id:'n',text:'已确认的识别文字',createdAt:'',method:'rules',category:'course',courseId:'c',classifiedBy:'manual',sources:[{id:'s',kind:'screenshot',name:'私有截图.png',size:100,path:'wxfile://tmp/s.png'}],candidates:[{id:'k',title:'上课',due:'',taskId:'',dismissed:false,kind:'reminder'}]}]
  return s
}
test('legacy v1 is migrated without any write on read; failure preserves original bytes',t=>{
  const old=fixture();delete old.reminders;delete old.tasks[0].kind;old.localExtension={a:42}
  const original=JSON.stringify(old,null,2);let raw=original,writes=0
  global.wx={getStorageSync:()=>raw,setStorageSync:(_key,v)=>{writes++;raw=v}}
  t.after(()=>delete global.wx)
  assert.deepEqual(store.read(),{...old,reminders:[]});assert.equal(raw,original);assert.equal(writes,0)
  store.update(s=>{s.settings.weeks++});assert.equal(writes,1);assert.deepEqual(JSON.parse(raw),{...old,settings:{...old.settings,weeks:old.settings.weeks+1},reminders:[]})
  for(const bad of [{...old,reminders:null},{...old,tasks:null},{...old,version:2}]) {const unchanged=raw=JSON.stringify(bad);assert.throws(()=>store.update(()=>{}));assert.equal(raw,unchanged);assert.equal(writes,1)}
  const legacyWire=JSON.parse(backup.encode(old));assert.ok(!('reminders' in legacyWire));assert.deepEqual(backup.restore(JSON.stringify(legacyWire),old).reminders,[])
})
test('local round trip retains provenance only on exact file, excerpt, page and quote match',()=>{
  const s=fixture(), text=backup.encode(s), out=backup.restore(text,s), r=out.reminders[0]
  assert.doesNotMatch(text,/wxfile|sourceKey|fileId/);assert.notEqual(r.fileId,'f');assert.equal(r.fileId,out.excerpts[0].fileId);assert.equal(r.sourceKey,signature(out.files.find(f=>f.id===r.fileId)));assert.equal(backup.encode(out),text)
  for (const mutate of [x=>x.files=[],x=>x.excerpts=[],x=>x.files[0].createdAt='replaced',x=>x.reminders[0].page='另一页',x=>x.excerpts[0].text='已替换段落']) {
    const changed=fixture();mutate(changed);const orphan=backup.restore(backup.encode(changed),s).reminders[0];assert.deepEqual(orphan,{...changed.reminders[0],fileId:'',sourceKey:'',excerptId:''})
  }
  const packet=JSON.parse(text)
  for (const row of [{date:'2027-02-29'},{time:'24:30'},{status:'???'},{quote:'不是原文'},{excerptId:'missing'},{path:'wxfile://tmp/a'},{sourceKey:'sensitive'}]) {assert.throws(()=>backup.decode(JSON.stringify({...packet,reminders:[{...packet.reminders[0],...row}]})))}
})
test('new collection metadata and kinds round trip locally and through deployed cloud decoder; private records never do',()=>{
  const s=fixture();s.notices[0].accessToken='PRIVATE-TOKEN';s.aiHistory=['PRIVATE-QUESTION'];const wire=cloud.encode(s), cloudPacket=JSON.parse(safePacket(wire));assert.ok(!('reminders' in cloudPacket));assert.match(wire,/已确认的识别文字/);assert.doesNotMatch(wire,/PRIVATE|本机专属|私人计划|第八页|不可上传|私有截图|wxfile/)
  for(const out of [backup.restore(backup.encode(s),s),cloud.restore(wire,s)]) {
    assert.deepEqual(out.tasks,s.tasks);const n=out.notices[0];for(const key of ['category','courseId','classifiedBy','channelId','eventId','candidates']) assert.deepEqual(n[key],s.notices[0][key]);assert.ok(!('accessToken' in n))
  }
  const restored=cloud.restore(wire,s);assert.deepEqual(restored.reminders,s.reminders);assert.deepEqual(restored.excerpts,s.excerpts);assert.equal(restored.files[0].path,s.files[0].path)
  let seq=0;const channels=require('../miniprogram/core/channels');channels.pullDemo(s,()=>String(++seq));const demoPacket=JSON.parse(cloud.encode(s));const demo=demoPacket.notices.find(n=>n.channelId==='local-demo');assert.ok(demo);assert.equal(channels.pullDemo(cloud.restore(safePacket(JSON.stringify(demoPacket)),s),()=>String(++seq)).repeated,1)
  for(const notices of [[{...demo,text:'伪造原文'}],[demo,{...demo,id:'duplicate'}]]) {const bad=JSON.stringify({...demoPacket,notices});assert.throws(()=>backup.restore(bad,s));assert.throws(()=>safePacket(bad))}
  const local=JSON.parse(backup.encode(s));local.reminders[0].excerptId='';for(const forbidden of [[],local.reminders]) {const injected=JSON.stringify({...cloudPacket,reminders:forbidden});assert.throws(()=>safePacket(injected));assert.throws(()=>cloud.restore(injected,s))}
  for (const patch of [{channelId:'private-group'},{eventId:'user-id'},{category:'secret'},{classifiedBy:'secret'}]) {const bad=JSON.stringify({...cloudPacket,notices:[{...cloudPacket.notices[0],...patch}]});assert.throws(()=>backup.decode(bad));assert.throws(()=>safePacket(bad))}
})
