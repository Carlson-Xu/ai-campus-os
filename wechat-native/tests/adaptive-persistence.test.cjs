'use strict'
const test=require('node:test'), assert=require('node:assert/strict')
const store=require('../miniprogram/core/store'), backup=require('../miniprogram/core/backup')
const cloud=require('../miniprogram/pages/sync/snapshot'), {safePacket}=require('../cloudfunctions/campusSync/service')
const date='2028-02-29', sourceDate='2028-02-28'
const markdown='# 私人学习档案\r\n\r\n- 复习时先回忆\n\n'
function sample(){
  const s=store.initial();s.settings.termStart=sourceDate;s.learningProfileMarkdown=markdown
  s.tasks=[{id:'t',title:'复习',done:false,due:'',selfStudy:true}]
  s.courses=[{id:'c',name:'语文',weekday:1,start:'08:00',end:'10:00',from:1,to:10,parity:'all',teacher:'',location:'201'}]
  s.courseExceptions=[{id:'e',courseId:'c',fromDate:sourceDate,toDate:date,start:'08:00',end:'10:00'}]
  s.flexWindows=[{id:'w',courseId:'c',sourceDate,date,start:'09:15',end:'09:40'}]
  s.blocks=[{id:'m',title:'手工安排',date,start:'18:00',end:'18:20',kind:'study'},
    {id:'u',title:'急事',date,start:'16:00',end:'17:00',kind:'urgent',engine:'adaptive-v1',movable:false},
    {id:'g',title:'课内复习',date,start:'09:20',end:'09:35',kind:'study',taskId:'t',engine:'adaptive-v1',movable:true,courseId:'c',sourceDate,courseName:'语文',room:'201'}];return s
}
test('explicit local and cloud round trips preserve exact grants, source occurrence, task eligibility and movement restrictions',()=>{
  const s=sample(), device={...store.initial(),learningProfileMarkdown:'# Device B'}, text=backup.encode(s), wire=cloud.encode(s)
  assert.equal(JSON.parse(text).learningProfileMarkdown,markdown)
  assert.doesNotMatch(wire,/learningProfileMarkdown|私人学习档案|复习时先回忆/)
  for(const out of [backup.restore(text,device),cloud.restore(safePacket(wire),device)]){
    for(const k of ['blocks','tasks','flexWindows','courses','courseExceptions']) assert.deepEqual(out[k],s[k])
    assert.ok(!('movable' in out.blocks[0]));assert.equal(out.blocks[1].movable,false)
  }
  assert.equal(backup.restore(text,device).learningProfileMarkdown,markdown)
  assert.equal(cloud.restore(wire,device).learningProfileMarkdown,device.learningProfileMarkdown)
  for (const value of ['',markdown]) {
    const injected=JSON.stringify({...JSON.parse(wire),learningProfileMarkdown:value})
    assert.throws(()=>safePacket(injected));assert.throws(()=>cloud.restore(injected,device))
  }
  assert.equal(backup.restore(backup.encode({...s,learningProfileMarkdown:''}),device).learningProfileMarkdown,'')
})
test('pre-adaptive backup never inherits local course grants, self-study flags or movable status',()=>{
  const device=sample(), legacy=sample();delete legacy.flexWindows;delete legacy.learningProfileMarkdown;delete legacy.tasks[0].selfStudy;legacy.blocks=legacy.blocks.slice(0,1)
  assert.ok(!('flexWindows' in legacy));assert.deepEqual(store.migrate(legacy).flexWindows,[])
  const text=backup.encode(legacy);assert.doesNotMatch(text,/flexWindows|learningProfileMarkdown|movable|selfStudy/)
  for(const out of [backup.restore(text,device),cloud.restore(text,device)]){
    assert.equal(out.learningProfileMarkdown,device.learningProfileMarkdown);assert.deepEqual(out.flexWindows,[]);assert.deepEqual(out.tasks,legacy.tasks);assert.deepEqual(out.blocks,legacy.blocks)
  }
})
test('reject malformed new fields before replacing any local record or accepting a cloud snapshot',()=>{
  const s=sample(), base=backup.encode(s), wire=cloud.encode(s)
  for(const value of [null,42,'a'.repeat(12001),'nul\0byte']){
    assert.throws(()=>store.validate({...s,learningProfileMarkdown:value}));assert.throws(()=>backup.decode(JSON.stringify({...JSON.parse(base),learningProfileMarkdown:value})))
  }
  for(const mutate of [p=>p.flexWindows=null,p=>delete p.flexWindows[0].sourceDate,p=>p.flexWindows[0].sourceDate='2027-02-29',p=>p.flexWindows[0].end='09:10',p=>p.flexWindows[0].courseId='',p=>p.flexWindows[0].allWeeks=true,p=>p.flexWindows.push(p.flexWindows[0]),p=>p.tasks[0].selfStudy='false',p=>p.blocks[1].movable=true,p=>p.blocks[2].movable='yes',p=>p.blocks[2].engine='unknown',p=>delete p.blocks[2].sourceDate]) {
    const p=JSON.parse(wire);mutate(p);const bad=JSON.stringify(p);assert.throws(()=>backup.restore(bad,s));assert.throws(()=>safePacket(bad))
  }
  assert.throws(()=>backup.encode({...s,flexWindows:[{...s.flexWindows[0],onlyWhen:'future constraint'}]}))
  assert.equal(backup.encode(s),base)
})
