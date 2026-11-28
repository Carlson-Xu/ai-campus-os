'use strict'
const test=require('node:test'), assert=require('node:assert/strict')
const store=require('../miniprogram/core/store'), notices=require('../miniprogram/core/notices')
const channels=require('../miniprogram/core/channels'), {options}=require('../miniprogram/core/source-labels')
const backup=require('../miniprogram/core/backup'), cloudBackup=require('../cloudfunctions/campusSync/protocol/backup')
const snapshot=require('../miniprogram/pages/sync/snapshot'), cloudPolicy=require('../cloudfunctions/campusSync/protocol/policy')
const {signature}=require('../miniprogram/core/review')
const course=(id,name)=>({id,name,weekday:1,start:'08:00',end:'09:00',from:1,to:20,parity:'all',teacher:'',location:''})
function page(name,query={}){
  let def; global.Page=v=>{def=v}
  try {const mod=require.resolve('../miniprogram/pages/'+name+'/index');delete require.cache[mod];require(mod)} finally {delete global.Page}
  const p={...def,data:structuredClone(def.data),setData(v){Object.assign(this.data,v)}};p.onLoad(query);p.onShow();return p
}
function disk(t){
  let data='';const calls=[];const blocked=key=>()=>{calls.push(key);throw Error('must not access '+key)}
  global.wx={getStorageSync:()=>data,getStorageInfoSync:()=>({keys:data?[store.KEY]:[]}),setStorageSync:(_,v)=>{data=v},request:blocked('request'),login:blocked('login'),cloud:{callFunction:blocked('cloud')},showToast(){}}
  global.getApp=()=>({globalData:{}});t.after(()=>{delete global.wx;delete global.getApp});return calls
}
const pick=value=>({detail:{value:String(value)}})
const indexOf=id=>options.findIndex(o=>o.id===id)

test('pasted materials keep exact original, source and explicit course without fake tasks',t=>{
  const calls=disk(t);store.update(s=>s.courses.push(course('a','数学'),course('b','数学')))
  const p=page('inbox');p.importSource(pick(indexOf('chaoxing')))
  const original='  数学期末考试复习资料已上传，供大家复习。\n';p.input(pick(original));p.onHide()
  const n=store.read().notices[0];assert.equal(n.text,original);assert.equal(n.sourceLabel,'chaoxing');assert.equal(n.category,'material');assert.equal(n.courseId,'');assert.deepEqual(n.candidates,[]);assert.equal(p.data.ambiguousCourse,true);assert.equal(p.data.activeSource,'学习通')
  p.importSource(pick(indexOf('qq')));assert.equal(store.read().notices[0].id,n.id);assert.equal(store.read().notices[0].sourceLabel,'qq')
  p.archiveCourse(pick(2));assert.equal(store.read().notices[0].courseId,'b');assert.equal(p.data.ambiguousCourse,false);assert.equal(store.read().tasks.length,0)
  const opened=page('inbox',{noticeId:n.id});assert.equal(opened.data.active.text,original);assert.equal(opened.data.activeSource,'QQ')
  const scoped=page('inbox',{courseId:'a'});scoped.importSource(pick(indexOf('other')));scoped.input(pick('本周讲义'));scoped.onHide();assert.equal(store.read().notices[0].courseId,'a');assert.equal(store.read().notices[0].sourceLabel,'other')
  assert.deepEqual(calls,[])
})

test('source labels are not connector IDs; deadline grounding excludes release and relative dates',()=>{
  const s=store.initial(), raw='【重要通知】紧急调课，明天上午签到。发布于 2028-01-01 09:00，请报名。请于 2028-02-29 12:30 提交作业。'
  assert.deepEqual(notices.ruleCandidates('【紧急通知】 2028-01-01 09:00 请报名').map(c=>c.due),[''])
  const a=notices.ingest(s,raw,store.id,null,{sourceLabel:'wechat'}).notice
  assert.equal(a.candidates.length,3);assert.deepEqual(a.candidates.map(c=>c.due),['','','2028-02-29T12:30']);assert.equal(s.tasks.length,0);assert.equal(a.channelId,undefined);assert.equal(a.eventId,undefined);assert.equal(a.publishedAt,undefined)
  assert.equal(notices.ingest(s,raw,store.id,null,{sourceLabel:'wechat'}).repeated,true)
  assert.equal(notices.ingest(s,raw,store.id,null,{sourceLabel:'qq'}).repeated,false)
  assert.throws(()=>notices.ingest(s,raw,store.id,null,{sourceLabel:'local-demo'}),/来源标签/)
  for(const key of ['chaoxing','wx-group','wechat','qq','other'])assert.throws(()=>channels.receive(s,store.id,key),/未授权|未接入/)
  notices.confirm(s,a.id,a.candidates[0].id,{title:'核对调课通知',kind:'reminder'},store.id);assert.equal(s.tasks.length,1)
})

test('course-scoped file page imports the selected file with its manual source and renders the stored record',t=>{
  const calls=disk(t), files=new Map([['selected',4]])
  wx.env={USER_DATA_PATH:'wxfile://usr'};wx.getFileSystemManager=()=>({statSync:p=>({size:files.get(p)}),mkdirSync(){},accessSync(p){if(!files.has(p))throw Error('ENOENT')},copyFileSync(p,d){files.set(d,files.get(p))}})
  wx.chooseMessageFile=options=>{calls.push('chooseMessageFile');options.success({tempFiles:[{name:'讲义.pdf',path:'selected'}]});options.complete()}
  store.update(s=>{s.courses.push(course('a','数学'),course('b','物理'));s.files.push({id:'old',name:'旧讲义.pdf',size:1,path:'legacy',courseId:'b'})})
  const p=page('files',{courseId:'a'});assert.equal(p.data.folderName,'数学');assert.equal(p.data.courses[p.data.ci].id,'a');assert.deepEqual(p.data.rows,[]);assert.deepEqual(calls,[])
  p.source(pick(p.data.sourceOptions.findIndex(o=>o.id==='qq')));p.add();const f=store.read().files[0];assert.equal(f.sourceLabel,'qq');assert.equal(f.courseId,'a');assert.ok(files.has(f.path));assert.deepEqual(p.data.rows.map(r=>r.source),['QQ']);assert.deepEqual(calls,['chooseMessageFile'])
  p.showAll();assert.equal(p.data.rows.length,2)
})

test('strict local and cloud backup round-trips tags without accepting forged adapter fields',()=>{
  const s=store.initial(), n=notices.ingest(s,'请查看数学讲义',store.id,null,{sourceLabel:'chaoxing'}).notice
  const f={id:'f',name:'资源.txt',path:'wxfile://usr/materials/f.txt',size:1,sourceLabel:'qq',createdAt:'2028-01-01T00:00:00.000Z'};s.files.push(f);s.excerpts.push({id:'e',fileId:f.id,sourceKey:signature(f),page:'1',text:'原文'})
  const wire=backup.encode(s);assert.doesNotMatch(wire,/wxfile/);assert.deepEqual(cloudBackup.decode(wire),backup.decode(wire));const restored=backup.restore(wire,store.initial());assert.equal(restored.notices[0].sourceLabel,n.sourceLabel);assert.equal(restored.files[0].sourceLabel,'qq');assert.equal(restored.files[0].detached,true)
  const sync=cloudBackup.decode(snapshot.encode(s));cloudPolicy.checkCloudPacket(sync);assert.equal(sync.notices[0].sourceLabel,'chaoxing');assert.deepEqual(sync.sources,[])
  const packet=JSON.parse(wire);for(const fields of [{sourceLabel:'local-demo'},{sourceLabel:'wechat',channelId:'wechat',eventId:'faux'},{sourceLabel:'https://arbitrary.example'}]){
    const bad=JSON.stringify({...packet,notices:[{...packet.notices[0],...fields}]});assert.throws(()=>backup.decode(bad));assert.throws(()=>cloudBackup.decode(bad))
  }
})
