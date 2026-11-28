'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const store = require('../miniprogram/core/store')
const memory = require('../miniprogram/core/learning-profile')
const horizon = require('../miniprogram/core/adaptive-plan')

const mon = '2027-03-08', tue = '2027-03-09'
const now = {date:mon, time:'16:00'}, request = {...now, days:2, goal:'deadline'}
const excerpt = '我习惯先用纸笔梳理。', secret = '绝不上传的私人记录-5821'
function dossier() {
  const s = store.initial()
  Object.assign(s.settings, {termStart:'2027-03-01', sleepStart:'23:00', sleepEnd:'07:00'})
  s.learningProfileMarkdown = memory.checked(['# 学习档案', excerpt, secret, '- 禁止：每天 17:00-23:00'].join('\n'))
  s.courses.push({id:'c', name:'光学原理', weekday:2, start:'07:30', end:'08:00', from:1, to:16, parity:'all', location:'理科楼'})
  s.courseExceptions.push({id:'makeup', courseId:'c', fromDate:'2027-03-02', toDate:mon, start:'16:10', end:'16:30'})
  s.tasks.push({id:'essay', title:'私人报告标题', done:false, selfStudy:true, minutes:70, due:tue+'T08:20', priority:'high'})
  s.blocks.push(
    {id:'history', date:'2027-03-05', start:'13:00', end:'14:10', kind:'study', taskId:'essay', title:'上周已排但未确认完成'},
    {id:'started', date:mon, start:'15:45', end:'16:10', kind:'study', engine:'adaptive-v1', movable:true, taskId:'essay', title:'不能移动的进行中学习'},
    {id:'fixed', date:mon, start:'16:30', end:'17:00', kind:'fixed', taskId:'', title:'固定约见'})
  return store.validate(s)
}
function permit(s) {
  s.flexWindows.push({id:'once', courseId:'c', sourceDate:'2027-03-02', date:mon, start:'16:20', end:'16:30'})
}
function spans(rows) { return rows.map(b=>[b.date,b.start,b.end]).sort((a,b)=>a.join().localeCompare(b.join())) }
function commit(s, p, clock=now) {
  let n=0; const prefix='test-'+s.blocks.length+'-'
  horizon.apply(s,p,clock,()=>prefix+(++n)); store.validate(s)
}

test('补课单次许可 → 次晨截止 → 急事挤出 20 分钟；历史计划不是完成证据', ()=>{
  const s=dossier(), originals=structuredClone(s.blocks)
  // Independently counted: remaining 10 minutes in progress, 50 tomorrow outside class.
  assert.deepEqual(horizon.preview(s,request).gaps.map(x=>[x.taskId,x.minutes]), [['essay',10]])
  permit(s)
  const untouched=structuredClone(s), plan=horizon.preview(s,request)
  assert.deepEqual(s,untouched); assert.deepEqual(plan.gaps,[])
  assert.deepEqual(spans(plan.add),[[mon,'16:20','16:30'],[tue,'07:00','07:30'],[tue,'08:00','08:20']])
  assert.deepEqual(plan.add.filter(b=>b.courseId).map(b=>[b.courseId,b.sourceDate,b.room]),[['c','2027-03-02','理科楼']])
  commit(s,plan)
  const before=structuredClone(s), morning=s.blocks.find(b=>b.date===tue && b.start==='07:00')
  // In-progress and manual commitments both veto urgent insertion, even if application is attempted.
  for (const [start,end] of [['16:00','16:05'],['16:35','16:45']]) {
    const veto=horizon.preview(s,{...request,urgent:{title:'来电',date:mon,start,end}})
    assert.ok(veto.conflicts.length); assert.throws(()=>commit(s,veto)); assert.deepEqual(s,before)
  }
  const emergency=horizon.preview(s,{...request,urgent:{title:'去取急件',date:tue,start:'07:05',end:'07:25'}})
  assert.deepEqual(s,before); assert.deepEqual(emergency.conflicts,[])
  assert.deepEqual(emergency.remove.map(b=>b.id),[morning.id])
  assert.deepEqual(spans(emergency.add.filter(b=>b.taskId==='essay')),[[tue,'07:00','07:05'],[tue,'07:25','07:30']])
  assert.equal(emergency.gaps.length,1)
  const [gap]=emergency.gaps; assert.deepEqual([gap.taskId,gap.minutes,gap.due],['essay',20,tue+'T08:20']); assert.ok(gap.reason)
  commit(s,emergency)
  for (const b of before.blocks.filter(b=>b.id!==morning.id)) assert.deepEqual(s.blocks.find(x=>x.id===b.id),b)
  assert.deepEqual(s.blocks.filter(b=>b.kind==='urgent').map(b=>[b.date,b.start,b.end,b.movable]),[[tue,'07:05','07:25',false]])
  assert.deepEqual(s.blocks.filter(b=>originals.some(o=>o.id===b.id)),originals)
  // Re-open tomorrow at 07:27. All Monday work and the 07:00 slot are history;
  // without user completion only 3 in progress + 20 after the regular class remain.
  const next=horizon.preview(s,{date:tue,time:'07:27',days:2})
  assert.deepEqual(next.gaps.map(g=>[g.taskId,g.minutes]),[['essay',47]])
  assert.ok(next.add.every(b=>b.date+'T'+b.start>=tue+'T07:27')); assert.equal(s.tasks[0].done,false)
})

// Only WeChat's platform and the remote LLM are doubles: the page, string-valued
// storage, API wrapper, gateway config, schema and prompts execute their real code.
test('更换服务端模型后仍使用同一本地方案；只有当次确认的连续原文可出设备', async t=>{
  const config=require('../miniprogram/config'), {run}=require('../cloudfunctions/campusAgent/service')
  const oldConfig={...config}, oldWx=global.wx, oldPage=global.Page
  t.after(()=>{Object.assign(config,oldConfig); if(oldWx===undefined)delete global.wx;else global.wx=oldWx;
    if(oldPage===undefined)delete global.Page;else global.Page=oldPage})
  t.mock.timers.enable({apis:['Date'], now:new Date(2027,2,8,16,0).getTime()})
  const disk=new Map(), events=[], upstream=[], env={CAMPUS_AI_ENABLED:'1',CAMPUS_AI_APPID:'app', OPENAI_BASE_URL:'https://a.invalid/v1',OPENAI_API_KEY:'fixture',OPENAI_MODEL:'A'}
  let modal, definition
  global.wx={getStorageSync:k=>disk.get(k)??'', getStorageInfoSync:()=>({keys:[...disk.keys()]}),setStorageSync:(k,v)=>disk.set(k,v),showModal:m=>{modal=m},
    cloud:{callFunction:async ({data})=>{
      events.push(structuredClone(data));return {result:await run(data,{APPID:'app',OPENID:'fixture-user'},env,()=>{},(cfg,messages)=>{
        upstream.push({model:cfg.model,url:cfg.endpoint,messages:structuredClone(messages)})
        const items=[{blockId:data.payload.blocks[0].id,action:'比较',reason:'模型 '+cfg.model+' 的只读建议'}]
        return JSON.stringify(data.payload.planning ? {items,feasibility:'not_proven',advice:'仅供参考'} : {items})
      })}
    }}}
  Object.assign(config,{enableAI:true,cloudEnv:'fixture'});global.Page=p=>{definition=p}
  const file=require.resolve('../miniprogram/pages/adaptive/index');delete require.cache[file];require(file)
  const p={...definition,data:structuredClone(definition.data),setData(values){Object.assign(this.data,values)}}
  const event=value=>({detail:{value}})
  // Create an actual permission through the page so its occurrence identity survives store serialization.
  store.replace(dossier());p.onShow();p.selectCourse({currentTarget:{dataset:{index:0}}})
  p.field({currentTarget:{dataset:{field:'winStart'}},detail:{value:'16:20'}});p.saveWindow()
  const baseline=store.raw();assert.deepEqual(store.read().flexWindows.map(w=>[w.date,w.sourceDate,w.start,w.end]),[[mon,'2027-03-02','16:20','16:30']])
  p.field({currentTarget:{dataset:{field:'days'}},detail:{value:'2'}});p.generate()
  const plan=structuredClone(p.plan);assert.deepEqual(spans(plan.add),[[mon,'16:20','16:30'],[tue,'07:00','07:30'],[tue,'08:00','08:20']])
  async function ask(confirm) {modal=null;p.askAI();assert.ok(modal,p.data.error);await modal.success({confirm});return modal.content}
  await ask(true);assert.equal(events.length,1);assert.equal(Object.hasOwn(events[0].payload,'selectedMarkdown'),false)
  assert.equal(upstream[0]?.model,'A',p.data.aiNote)
  Object.assign(env,{OPENAI_MODEL:'B',OPENAI_BASE_URL:'https://b.invalid/v1',OPENAI_API_KEY:'different-fixture'})
  p.toggleMd(event(true));p.excerpt(event('并非档案原文'));modal=null;p.askAI();assert.equal(modal,null);assert.equal(events.length,1)
  p.excerpt(event(excerpt));assert.ok((await ask(false)).includes(excerpt));assert.equal(events.length,1,'取消发送不能离开设备')
  await ask(true);assert.equal(events.length,2);assert.equal(events[1].payload.selectedMarkdown,excerpt)
  assert.deepEqual(upstream.map(x=>[x.model,new URL(x.url).hostname]),[['A','a.invalid'],['B','b.invalid']],p.data.aiNote)
  assert.ok(p.data.aiNote.includes('模型 B'));assert.deepEqual(p.plan,plan);assert.equal(store.raw(),baseline)
  for(const [i,packet] of events.entries()) {
    const messages=upstream[i].messages, wire=JSON.stringify([packet,messages]);
    for(const disallowed of [secret,'私人报告标题','理科楼','固定约见','绝不上传','17:00-23:00']) assert.ok(!wire.includes(disallowed),disallowed)
    assert.ok(!messages[0].content.includes(excerpt));assert.equal(messages[1].content.includes(excerpt),i===1)
  }
  assert.equal(p.data.aiReady,true);p.useAI();assert.deepEqual(p.plan,plan);assert.equal(p.data.aiReady,false);assert.equal(store.raw(),baseline)
  p.onHide();p.onShow();p.generate();assert.deepEqual(p.plan,plan);assert.equal(p.data.includeMd,false)
  await ask(true);assert.equal(events.length,3);assert.ok(!JSON.stringify(events[2]).includes(excerpt));assert.equal(store.raw(),baseline)
})
