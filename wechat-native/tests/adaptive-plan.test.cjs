const test=require('node:test'), assert=require('node:assert/strict')
const P=require('../miniprogram/core/adaptive-plan'), S=require('../miniprogram/core/schedule'), store=require('../miniprogram/core/store')
const date='2099-01-05', next=S.shift(date,1), q={date,time:'08:00',days:2}
const task=(id,minutes,due='',extra={})=>({id,title:id,minutes,due,done:false,...extra})
const block=(id,start,end,extra={})=>({id,title:id,date,start,end,kind:'fixed',...extra})
const owned={kind:'study',engine:'adaptive-v1',movable:true,taskId:'read'}
const course={id:'db',name:'数据课',location:'明理203',weekday:1,start:'09:00',end:'10:30',from:1,to:20,parity:'odd'}
function base(){const s=store.initial();s.settings.termStart=date;return s}
const minutes=arr=>arr.reduce((n,b)=>n+S.minute(b.end)-S.minute(b.start),0)
function commit(s,p,now=q){let n=0;return P.apply(s,p,now,()=>`new${++n}`)}
const clone=o=>JSON.parse(JSON.stringify(o))
test('跨日分配，精确到 deadline；只计未来已排分钟，不假定过去或进行中已完成',()=>{
  const s=base();s.tasks=[task('read',70,next+'T07:30')];s.blocks=[block('past','07:00','07:20',{...owned}),block('ongoing','07:40','08:15',{...owned}),block('lock','08:30','23:00'),block('afterdue','07:25','07:55',{date:next,taskId:'read'})]
  const before=clone(s),p=P.preview(s,q);assert.deepEqual(s,before);assert.deepEqual(p.remove,[])
  assert.deepEqual(p.add.map(b=>[b.date,b.start,b.end]),[[date,'08:15','08:30'],[next,'07:00','07:25']]);assert.equal(p.gaps[0].minutes,10);assert.equal(p.gaps[0].needed,50);assert.equal(p.gaps[0].allocated,40)
  commit(s,p);assert.deepEqual(s.blocks.slice(0,4),before.blocks);assert.equal(P.preview(s,q).add.length,0)
})
test('调课按真实日期，显式授权只可在该单次课子窗排自习任务且保留来源/教室',()=>{
  const s=base();s.courses=[course];s.courseExceptions=[{id:'m',courseId:'db',fromDate:date,toDate:next,start:'10:00',end:'11:30'}];s.tasks=[task('read',30,next+'T11:00',{selfStudy:true})]
  s.flexWindows=[{id:'permit',courseId:'db',date:next,sourceDate:date,start:'10:10',end:'10:40'}]
  const request={date:next,time:'10:00',days:1}, p=P.preview(s,request), b=p.add[0];assert.equal(b.start,'10:10');assert.equal(b.end,'10:40');assert.equal(b.room,'明理203');assert.equal(b.courseName,'数据课');assert.equal(b.sourceDate,date);assert.equal(P.conflictsForBlock(s,b).length,0)
  for (const mutate of [v=>v.flexWindows=[],v=>v.flexWindows[0].sourceDate=next,v=>v.flexWindows[0].date=date,v=>v.flexWindows[0].start='09:59',v=>v.tasks[0].selfStudy=false,v=>v.courses.push({...course,id:'two',weekday:2,start:'10:00',end:'11:30'})]) {
    const bad=clone(s);mutate(bad);const z=P.preview(bad,request);assert.deepEqual(z.add,[]);assert.equal(z.gaps[0].minutes,30);assert.ok(P.conflictsForBlock(bad,b).length)
  }
  assert.equal(S.occurrences(s,date).length,0);assert.equal(S.occurrences(s,next).length,1)
})
test('急事仅替换冲突的本引擎未来块；重排至截止时间并说明缺口',()=>{
 const s=base();s.tasks=[task('read',80,date+'T10:00')];s.blocks=[block('moving','09:00','09:40',owned),block('other','08:10','08:50',owned),block('legacy','08:50','09:00',{kind:'study',movable:true})]
 const urgent={title:'临时会议',date,start:'09:00',end:'09:55'}, input={...q,urgent};const p=P.preview(s,input);assert.deepEqual(p.remove.map(b=>b.id),['moving']);assert.equal(p.add.filter(b=>b.kind==='urgent')[0].movable,false);assert.equal(minutes(p.add.filter(b=>b.kind==='study')),15);assert.equal(p.gaps[0].minutes,25);commit(s,p);assert.deepEqual(s.blocks.slice(0,2).map(b=>b.id),['other','legacy'])
})
test('固定课（含许可窗）、固定手动块、已开始本引擎块、睡眠拒绝急事；无部分写入',()=>{
 const s=base();s.courses=[course];s.flexWindows=[{id:'w',date,courseId:'db',sourceDate:date,start:'09:10',end:'09:30'}];s.blocks=[block('开工','08:00','08:10',owned),block('手工','10:30','11:00',{movable:true})]
 for(const [start,end,title] of [['09:10','09:20','数据课'],['08:05','08:06','开工'],['10:50','11:00','手工'],['23:01','23:02','睡眠']]) {const before=clone(s);const p=P.preview(s,{...q,urgent:{title:'急事',date,start,end}});assert.ok(p.conflicts.some(c=>c.title===title));assert.equal(p.remove.length+p.add.length,0);assert.throws(()=>commit(s,p),/硬约束/);assert.deepEqual(s,before)}
})
test('Markdown结构化偏好/禁止、任务目标与窗口外缺口：禁止优先，不解释自由文本',()=>{
 const s=base();s.tasks=[task('report',60,date+'T12:00'),task('short',10,date+'T15:00',{priority:'high'})];s.learningProfileMarkdown='禁止早读（普通文本）\n- 偏好：周一 09:00-10:30\n- 禁止：工作日 09:20-09:40';const p=P.preview(s,q);assert.deepEqual(p.add.filter(b=>b.taskId==='report').map(b=>[b.start,b.end]),[['09:00','09:20'],['09:40','10:20']]);for(const goal of ['short','priority'])assert.equal(P.preview(s,{...q,goal}).add[0].taskId,'short')
 s.tasks=[task('late',5,date+'T07:59'),task('later',5000)];const z=P.preview(s,q);assert.match(z.gaps[0].reason,/截止已过/);assert.match(z.gaps[1].reason,/范围/)
})
test('应用在事务内重算：拒绝陈旧来源、任务、更改预览、已开始、ID 碰撞；均不写入',()=>{
 for(const mode of ['course','task','profile','blocks','flex','tamper','clock','id']) {const s=base();s.tasks=[task('read',60)];s.blocks=[block('old','13:00','13:20')];const p=P.preview(s,q);let now=q
 if(mode==='course')s.courses=[course];if(mode==='task')s.tasks[0].minutes++;if(mode==='profile')s.learningProfileMarkdown='- 偏好：每天 12:30-14:00';if(mode==='blocks')s.blocks[0].title='变';if(mode==='flex')s.flexWindows=[{id:'w',date,sourceDate:date,courseId:'x',start:'09:00',end:'09:10'}];if(mode==='tamper')p.add[0].start='01:00';if(mode==='clock')now={date,time:'08:01'};const before=clone(s);assert.throws(()=>P.apply(s,p,now,()=>mode==='id'?'old':'new'));assert.deepEqual(s,before)}
})
