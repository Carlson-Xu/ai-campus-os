'use strict'
// Run the actual page lifecycle / core commands with a string-valued device store.
// No WeChat login, connector, real upload or external AI is used by these tests.
const test = require('node:test')
const assert = require('node:assert/strict')
const store = require('../miniprogram/core/store')
const notices = require('../miniprogram/core/notices')
const planner = require('../miniprogram/core/smart-plan')
const schedule = require('../miniprogram/core/schedule')
const backup = require('../miniprogram/core/backup')

function page(name) {
  let definition
  global.Page = value => { definition = value }
  try {
    const file = require.resolve('../miniprogram/pages/' + name + '/index')
    delete require.cache[file]; require(file)
  } finally { delete global.Page }
  return {...definition, data:structuredClone(definition.data), setData(delta){Object.assign(this.data,delta)}}
}
function device(t) {
  const disk = new Map(), remote = [], navigation = []
  const trap = method => () => { remote.push(method); throw Error('unexpected external call: '+method) }
  global.wx = {getStorageSync:k=>disk.get(k)??'', setStorageSync:(k,v)=>disk.set(k,v),
    getStorageInfoSync:()=>({keys:[...disk.keys()]}), navigateTo:({url})=>navigation.push(url),
    cloud:{init:trap('cloud.init'),callFunction:trap('callFunction'),uploadFile:trap('uploadFile')},
    request:trap('request'), login:trap('login'), showToast(){}}
  let app
  global.App = a => {app=a}
  try { const entry=require.resolve('../miniprogram/app'); delete require.cache[entry]; require(entry) }
  finally {delete global.App}
  global.getApp=()=>app; app.onLaunch()
  t.after(()=>{delete global.getApp; delete global.wx})
  return {remote,navigation,app}
}
const date='2027-03-01', db='course-db'
const prefs={start:'08:00',end:'12:00',session:30,rest:10,budget:60,goal:'先做临期任务'}

test('演示源自动入箱→课程归档与原文→重复事件→人工确认→约束内的已确认计划', t=>{
  const {remote,navigation}=device(t)
  store.update(s=>{
    s.settings.termStart=date
    s.courses.push({id:db,name:'数据库',weekday:1,start:'08:00',end:'09:00',from:1,to:16,parity:'all',teacher:'',location:''})
    s.blocks.push({id:'fixed',date,start:'09:30',end:'10:30',kind:'fixed',title:'组会',taskId:''})
  })
  const source=page('channels'); source.onShow()
  let s=store.read(); assert.equal(s.notices.length,1,source.data.error)
  const n=s.notices[0]; assert.equal(n.channelId,'local-demo'); assert.ok(n.eventId)
  assert.equal(n.category,'task'); assert.equal(n.courseId,db); assert.equal(n.classifiedBy,'rules')
  assert.equal(n.text,'【本地演示】数据库实验报告周五晚上八点前交，下周二带纸质版。'); assert.ok(n.candidates.length>0); assert.equal(s.tasks.length,0)
  const dossier=page('course-detail'); dossier.onLoad({id:db}); dossier.onShow()
  assert.deepEqual(dossier.data.notices.map(x=>x.id),[n.id]); dossier.openNotice({currentTarget:{dataset:{id:n.id}}})
  assert.equal(navigation.at(-1),'/pages/inbox/index?noticeId='+encodeURIComponent(n.id))
  page('channels').onShow(); assert.deepEqual(store.read().notices,[n], 'replaying a source event cannot rewrite the original')
  const c=n.candidates.find(c=>c.kind==='task'); assert.ok(c); assert.equal(c.due,'','no machine-invented deadline')
  const draft={...c,minutes:60,courseId:db,due:date+'T11:30'}
  let taskId; store.update(s=>{taskId=notices.confirm(s,n.id,c.id,draft,store.id).taskId})
  store.update(s=>assert.equal(notices.confirm(s,n.id,c.id,draft,store.id).repeated,true))
  page('channels').onShow(); s=store.read(); assert.equal(s.tasks.length,1)
  assert.equal(s.tasks[0].sourceId,n.id); assert.equal(s.tasks[0].courseId,db); assert.equal(s.notices[0].text,n.text)
  assert.equal(s.notices[0].candidates.find(x=>x.id===c.id).taskId,taskId)
  const plans=planner.candidates(s,date,prefs,0); assert.ok(plans.length>0)
  const choice=plans.find(x=>x.minutes===60); assert.ok(choice,'there are 60 available study minutes')
  let end=-Infinity,total=0
  for(const b of choice.blocks){
    const a=schedule.minute(b.start),z=schedule.minute(b.end)
    assert.equal(b.taskId,taskId); assert.equal(b.date,date); assert.ok(a>=end+10 && z>a && z-a<=30)
    assert.ok(a>=540 && z<=690 && (z<=570 || a>=630),'independent course, meeting and deadline bounds')
    total+=z-a; end=z
  }
  assert.equal(total,60); assert.equal(store.read().blocks.length,1,'a preview is not a write')
  store.update(s=>planner.commit(s,date,prefs,0,0,choice,store.id)); s=store.read()
  assert.deepEqual(s.blocks.filter(x=>x.taskId===taskId).map(({id,...b})=>b),choice.blocks)
  // Verify the same confirmed source survives a real allowlisted export/restore, not just RAM.
  store.replace(backup.restore(backup.encode(s),store.initial())); page('channels').onShow()
  const restored=store.read(); assert.deepEqual(restored.notices,s.notices); assert.deepEqual(restored.tasks,s.tasks)
  assert.deepEqual(restored.blocks,s.blocks); assert.deepEqual(remote,[])
})

test('相同原文不等于相同来源；未配置环境也不初始化或调用云服务', t=>{
  const {remote,app}=device(t); assert.equal(app.globalData.cloudReady,false); assert.equal(app.globalData.aiEnabled,false)
  const channels=require('../miniprogram/core/channels')
  const before=store.raw()
  for(const channelId of ['chaoxing','wx-group','unknown']) {
    assert.throws(()=>store.update(s=>channels.receive(s,store.id,channelId)),/未授权|未接入/)
    assert.equal(store.raw(),before,channelId+' must not create a local record')
  }
  const src=page('channels'); src.onShow(); const demo=store.read().notices[0]; assert.ok(demo)
  store.update(s=>assert.equal(notices.ingest(s,demo.text,store.id).repeated,false))
  src.onShow(); const s=store.read(); assert.equal(s.notices.length,2)
  assert.equal(s.notices.filter(x=>x.channelId===demo.channelId && x.eventId===demo.eventId).length,1)
  assert.equal(s.notices.filter(x=>!x.channelId && !x.eventId).length,1); assert.deepEqual(remote,[])
})
