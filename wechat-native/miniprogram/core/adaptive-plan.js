'use strict'

// Pure, civil-date planning. schedule.occurrences is the authority on make-ups,
// cancellations and week parity; a permission never removes the course itself.
const S = require('./schedule')
const { validDue } = require('./notices')
const ENGINE = 'adaptive-v1'
const clock = n => ('0' + Math.floor(n / 60)).slice(-2) + ':' + ('0' + n % 60).slice(-2)
const instant = (date, time) => date + 'T' + time
const validDate = d => Number.isFinite(S.day(d))
const overlap = (a,b,c,d) => a < d && c < b
const len = b => S.minute(b.end) - S.minute(b.start)
const rank = t => t.priority === 'high' ? 0 : t.priority === 'low' ? 2 : 1
function normalize(q) {
  if (!q || !validDate(q.date) || !Number.isFinite(S.minute(q.time))) throw Error('请选择有效的预览日期和当前时间。')
  const {date,time,days=7,goal='deadline'} = q
  if (!Number.isInteger(days) || days < 1 || days > 60 || !['deadline','priority','short'].includes(goal)) throw Error('排程范围须为 1–60 天，并选择有效目标。')
  const r = {date,time,days,goal}
  if (q.urgent != null) {
    const {title,date:d,start,end} = q.urgent
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 120 || !validDate(d) || !(S.minute(start)<S.minute(end)) || instant(d,start)<instant(date,time) || d>S.shift(date,days-1)) throw Error('急事须有标题，且完整位于未来的排程范围内。')
    r.urgent = {title:title.trim(),date:d,start,end}
  }
  return r
}
function owned(b) { return b.engine === ENGINE && b.movable === true && b.kind === 'study' && b.taskId }
function sleep(cfg) {
  const a=S.minute(cfg.sleepStart), b=S.minute(cfg.sleepEnd)
  if (!Number.isFinite(a+b)) throw Error('睡眠设置无效。')
  return (a<b ? [[a,b]] : [[0,b],[a,1440]]).filter(([x,y])=>x<y).map(([a,b])=>({a,b,title:'睡眠',reason:'睡眠为硬约束'}))
}
function calendar(state,date,fixed,rules) {
  const hard = sleep(state.settings)
  for (const b of fixed) if (b.date===date) hard.push({a:S.minute(b.start),b:S.minute(b.end),title:b.title,reason:'固定或已开始的安排不可替换'})
  const courses = S.occurrences(state,date).map(c=>{
    const a=S.minute(c.start), b=S.minute(c.end)
    const windows=(state.flexWindows||[]).filter(w=>w.courseId===c.id && w.date===date && w.sourceDate===c.sourceDate).map(w=>[S.minute(w.start),S.minute(w.end)]).filter(([x,y])=>a<=x && x<y && y<=b)
    return {a,b,c,windows,title:c.name,reason:'上课为硬约束；急事不能占用课堂'}
  })
  const daily=rules.filter(r=>r.weekdays.includes(S.weekday(date))).map(r=>({a:S.minute(r.start),b:r.end==='24:00'?1440:S.minute(r.end),kind:r.kind}))
  return {hard,courses,daily}
}
// Slice only at constraint boundaries. A slice belongs to at most one course:
// overlapping courses cannot be authorized by a permit for just one of them.
function slices({hard,courses,daily},date,floor) {
  const cuts=new Set([floor,1439]) // persisted HH:mm endpoints stop at 23:59
  for (const r of [...hard,...courses,...daily]) { cuts.add(r.a); cuts.add(r.b) }
  for (const r of courses) for (const [a,b] of r.windows) { cuts.add(a); cuts.add(b) }
  const pts=Array.from(cuts).filter(n=>n>=floor && n<=1439).sort((a,b)=>a-b), out=[]
  for (let i=1;i<pts.length;i++) {
    const a=pts[i-1], b=pts[i], hit=r=>overlap(a,b,r.a,r.b)
    if (hard.some(hit) || daily.some(r=>r.kind==='avoid' && hit(r))) continue
    const inClass=courses.filter(hit)
    if (inClass.length>1 || (inClass.length && !inClass[0].windows.some(([x,y])=>x<=a && b<=y))) continue
    const course=inClass.length?inClass[0].c:null, prefer=daily.some(r=>r.kind==='prefer' && hit(r))
    const prev=out[out.length-1]
    if (prev && prev.b===a && prev.course===course && prev.prefer===prefer && (!course || inClass[0].windows.some(([x,y])=>x<=prev.a && b<=y))) prev.b=b
    else out.push({date,a,b,course,prefer})
  }
  return out
}
// A historical plan is not evidence of completion. Credit only the future
// portion of an existing allocation that can still contribute before deadline.
function credit(block,due,request) {
  if (block.date<request.date || (due && block.date>due.slice(0,10))) return 0
  const floor=block.date===request.date?S.minute(request.time):0
  const ceil=due && block.date===due.slice(0,10)?S.minute(due.slice(11)):1440
  return Math.max(0,Math.min(S.minute(block.end),ceil)-Math.max(S.minute(block.start),floor))
}
function build(state,input,deadlineFirst) {
  const request=normalize(input), {date,time,days,urgent,goal}=request, now=instant(date,time), last=S.shift(date,days-1)
  if (state.courses.length && S.weekday(state.settings.termStart)!==1) throw Error('请先设置有效的学期周一，无法确定真实课表。')
  const rules = state.learningProfileMarkdown ? require('./learning-profile').snapshot(state).timeRules : []
  // Exact equality rather than a weak hash. This token is transient, local only.
  const snapshot=JSON.stringify([state.settings,state.tasks,state.courses,state.courseExceptions,state.blocks,state.flexWindows||[],rules])
  const fixed=[], pool=[], add=[], remove=[], conflicts=[], gaps=[], slots=[], questions=[]
  for (const b of state.blocks) {
    if (!validDate(b.date) || !(len(b)>0)) throw Error('已有安排时间无效，请先核对。')
    const mayMove=owned(b) && b.date<=last && instant(b.date,b.start)>now
    // An urgent insertion is surgical. Unrelated plans do not get churned.
    if (mayMove && (!urgent || (b.date===urgent.date && b.start<urgent.end && urgent.start<b.end))) pool.push(b)
    else fixed.push(b)
  }
  for (let i=0;i<days;i++) {
    const d=S.shift(date,i), cal=calendar(state,d,fixed,rules)
    if (urgent && urgent.date===d) {
      const a=S.minute(urgent.start), b=S.minute(urgent.end)
      for (const h of [...cal.hard,...cal.courses]) if (overlap(a,b,h.a,h.b)) conflicts.push({date:d,start:clock(Math.max(a,h.a)),end:clock(Math.min(b,h.b)),title:h.title,reason:h.reason})
      cal.hard.push({a,b,title:urgent.title})
    }
    slots.push(...slices(cal,d,i===0?S.minute(time):0))
  }
  if (conflicts.length) return {request,snapshot,add,remove,conflicts,gaps,questions}
  if (urgent) add.push({...urgent,kind:'urgent',engine:ENGINE,movable:false})
  const tasks=state.tasks.filter(t=>!t.done).map(t=>{
    if (!validDue(t.due) || !Number.isSafeInteger(t.minutes) || t.minutes<1) {
      questions.push({taskId:t.id,title:t.title,reason:!validDue(t.due)?'请核对截止时间':'请补充剩余估时（分钟）'})
      return {t,left:0}
    }
    const allocated=fixed.filter(b=>b.taskId===t.id).reduce((sum,b)=>{
      const n=credit(b,t.due,request)
      if (!n) return sum
      // Even an immovable block is not usable study time if permission was
      // revoked, another fixed event overlaps, or the course was rescheduled.
      const others={...state,blocks:fixed.filter(x=>x!==b && x.date===b.date)}
      if (conflictsForBlock(others,b).length) return sum
      return sum+n
    },0)
    return {t,left:t.minutes-allocated}
  }).filter(r=>r.left>0)
  tasks.sort((x,y)=>{
    const due=(x.t.due||'9999').localeCompare(y.t.due||'9999'), pref=goal==='priority'?rank(x.t)-rank(y.t):goal==='short'?x.left-y.left:0
    return (deadlineFirst?due:pref) || (deadlineFirst?pref:due) || rank(x.t)-rank(y.t) || x.t.id.localeCompare(y.t.id)
  })
  for (const row of tasks) {
    const {t}=row, needed=row.left
    // Prefer explicit routine windows, then reserve ordinary time for tasks
    // that cannot be done in class. Every placement is still clipped at due.
    const choices=slots.filter(s=>!s.course || t.selfStudy===true).sort((x,y)=>Number(y.prefer)-Number(x.prefer) || Number(!!y.course)-Number(!!x.course) || x.date.localeCompare(y.date) || x.a-y.a)
    for (const s of choices) {
      if (!row.left) break
      if (t.due && s.date>t.due.slice(0,10)) continue
      const limit=t.due && s.date===t.due.slice(0,10)?Math.min(s.b,S.minute(t.due.slice(11))):s.b
      const n=Math.min(row.left,limit-s.a); if (n<=0) continue
      const block={title:t.title,taskId:t.id,date:s.date,start:clock(s.a),end:clock(s.a+n),kind:'study',engine:ENGINE,movable:true}
      if (s.course) Object.assign(block,{courseId:s.course.id,sourceDate:s.course.sourceDate,courseName:s.course.name,room:s.course.location||''})
      const same=pool.findIndex(b=>Object.keys(block).every(k=>block[k]===b[k]) && !!b.courseId===!!block.courseId)
      if (same<0) add.push(block); else pool.splice(same,1) // unchanged IDs survive a fresh preview
      s.a+=n; row.left-=n
    }
    if (row.left) gaps.push({taskId:t.id,title:t.title,due:t.due,needed,allocated:needed-row.left,minutes:row.left,reason:t.due && t.due<=now?'截止已过':t.due && t.due.slice(0,10)<=last?'截止前可用时间不足':'本次排程范围内时间不足'})
  }
  return {request,snapshot,add:add.sort((x,y)=>x.date.localeCompare(y.date)||x.start.localeCompare(y.start)),remove:pool.map(b=>({...b})),conflicts,gaps,questions}
}
function preview(state,input) {
  const selected=build(state,input,false)
  if (!selected.gaps.length || selected.conflicts.length) return selected
  // If a preference costs deadline coverage, retry with earliest deadlines and
  // scarce self-study slots first. Prefer the smaller shortage at the earliest
  // affected deadline; keep the chosen strategy when coverage is identical.
  const fallback=build(state,input,true), cutoffs=Array.from(new Set([...selected.gaps,...fallback.gaps].map(g=>g.due||'9999'))).sort()
  for (const d of cutoffs) {
    const short=p=>p.gaps.reduce((n,g)=>n+((g.due||'9999')===d?g.minutes:0),0)
    if (short(fallback)!==short(selected)) return short(fallback)<short(selected)?fallback:selected
  }
  return selected
}
function apply(state,plan,now,idFn) {
  const stale=()=>{throw Error('快照、时间或方案已变化，请重新生成。')}
  if (!plan || !now || !validDate(now.date) || !Number.isFinite(S.minute(now.time))) stale()
  const fresh=preview(state,plan.request)
  if (JSON.stringify(fresh)!==JSON.stringify(plan)) stale()
  if (fresh.conflicts.length) throw Error('急事与硬约束冲突，未应用。')
  const at=instant(now.date,now.time), initial=instant(fresh.request.date,fresh.request.time)
  if (at<initial || fresh.add.some(b=>instant(b.date,b.start)<at) || fresh.remove.some(b=>instant(b.date,b.start)<=at)) stale()
  const ids=new Set(state.blocks.map(b=>b.id)), drop=new Set(fresh.remove.map(b=>b.id))
  const created=fresh.add.map(b=>{const id=idFn(); if (typeof id!=='string' || !id.trim() || ids.has(id)) throw Error('安排标识无效或重复，未应用。'); ids.add(id); return {...b,id}})
  state.blocks=state.blocks.filter(b=>!drop.has(b.id)).concat(created)
  return {added:created.length,removed:drop.size}
}
// Pass state WITHOUT the block under inspection; other overlapping blocks are
// never excused just because a course has granted a study window.
function conflictsForBlock(state,b) {
  if (!validDate(b.date) || !(len(b)>0)) return ['日期或起止时间无效']
  const cal=calendar(state,b.date,state.blocks,[]), a=S.minute(b.start), e=S.minute(b.end)
  const hit=r=>overlap(a,e,r.a,r.b), courses=cal.courses.filter(hit), result=cal.hard.filter(hit).map(r=>r.title)
  const authorized=courses.length===1 && owned(b) && state.tasks.some(t=>t.id===b.taskId && t.selfStudy===true) &&
    courses[0].c.id===b.courseId && courses[0].c.sourceDate===b.sourceDate && courses[0].windows.some(([x,y])=>x<=a && e<=y)
  if (!authorized) result.push(...courses.map(c=>c.title))
  return result
}
module.exports={preview,apply,conflictsForBlock}
