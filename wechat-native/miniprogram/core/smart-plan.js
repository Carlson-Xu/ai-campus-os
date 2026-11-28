'use strict'
const S = require('./schedule')
const {validDue} = require('./notices')
const defaults = {start:'07:00',end:'21:00',session:45,rest:10,budget:90,goal:'先做临期任务'}
const goals = ['先做临期任务','先做高优任务','先完成短任务']
const clock = n => ('0'+Math.floor(n/60)).slice(-2)+':'+('0'+(n%60)).slice(-2)
const span = b => S.minute(b.end)-S.minute(b.start)
const rank = priority => priority==='high'?0:priority==='low'?2:1
function preferences(input) {
  const p = Object.assign({},defaults,input)
  if (!(S.minute(p.start)<S.minute(p.end))) throw Error('学习开始时间须早于结束时间，不能跨天。')
  for(const [key,min,max] of [['session',5,180],['rest',0,60],['budget',5,720]]) {
    p[key]=Number(p[key]); if(!Number.isInteger(p[key]) || p[key]<min || p[key]>max) throw Error('单段须为 5–180 分钟，间休 0–60 分钟，学习总量 5–720 分钟。')
  }
  if(!goals.includes(p.goal)) throw Error('请选择本次学习目标。')
  return p
}
function candidates(s,date,input,earliest=0) {
  const p=preferences(input)
  if(!Number.isFinite(S.day(date)) || S.weekday(s.settings.termStart)!==1) return []
  const lo=Math.max(earliest,S.minute(p.start)), hi=S.minute(p.end)
  const reserved=S.occupied(s,date).slice(), allocated=new Map()
  let availableBudget=p.budget
  for(const b of s.blocks) {
    if(b.taskId) allocated.set(b.taskId,(allocated.get(b.taskId)||0)+span(b))
    if(b.date===date && b.kind==='study') {
      availableBudget-=span(b)
      reserved.push({a:S.minute(b.start)-p.rest,b:S.minute(b.end)+p.rest})
    }
  }
  if(!(availableBudget>0))return []
  const tasks=s.tasks.map(t=>({task:t,left:t.minutes-(allocated.get(t.id)||0)})).filter(({task:t,left})=>!t.done && Number.isSafeInteger(left) && left>0 && validDue(t.due) && (!t.due || t.due.slice(0,10)>=date))
  const byDue=(x,y)=>(x.due||'9999').localeCompare(y.due||'9999')
  tasks.sort((a,b)=>(p.goal===goals[1]?rank(a.task.priority)-rank(b.task.priority):p.goal===goals[2]?a.left-b.left:0)||byDue(a.task,b.task)||a.task.id.localeCompare(b.task.id))
  const seen=new Set(), out=[]
  for(const [id,label,delay,cap] of [['early','尽早开始',0,p.session],['buffer','留出启动缓冲',15,p.session],['short','短段推进',0,Math.max(5,Math.ceil(p.session/2))]]) {
    let cursor=lo, budget=availableBudget, lastEnd=-Infinity
    const gaps=[]
    for(const r of reserved.slice().sort((a,b)=>a.a-b.a)){if(r.a>cursor) gaps.push([cursor,Math.min(hi,r.a)]);cursor=Math.max(cursor,r.b)}
    if(cursor<hi) gaps.push([cursor,hi]);const blocks=[]
    const firstGap=gaps.find(([a,b])=>a<b), startFloor=(firstGap?firstGap[0]:hi)+delay
    for(const row of tasks){let left=row.left;const t=row.task,limit=t.due.slice(0,10)===date?S.minute(t.due.slice(11)):hi
      for(const gap of gaps){while(left && budget){const a=Math.max(gap[0],lastEnd+p.rest,startFloor),b=Math.min(a+cap,a+left,a+budget,limit,gap[1]);if(b<=a)break
        blocks.push({taskId:t.id,title:t.title,date,start:clock(a),end:clock(b),kind:'study'});left-=b-a;budget-=b-a;gap[0]=b;lastEnd=b
      }}if(!budget)break
    }
    const key=JSON.stringify(blocks);if(!blocks.length||seen.has(key))continue
    seen.add(key);out.push({id,label,blocks,minutes:availableBudget-budget,summary:`${label} · ${blocks.length} 段 / ${availableBudget-budget} 分钟 · ${blocks[0].start}–${blocks[blocks.length-1].end}`})
  }
  return out
}
// Recompute locally in the store transaction. The model can never supply a block.
function commit(s,date,p,generatedAt,earliest,choice,id){
  const fresh=candidates(s,date,p,generatedAt).find(c=>c.id===choice.id)
  if(!fresh || JSON.stringify(fresh.blocks)!==JSON.stringify(choice.blocks) || fresh.blocks.some(b=>S.minute(b.start)<earliest || S.conflicts(s,b).length)) throw Error('可用时段、任务或截止条件已变化，请重新生成。')
  s.blocks.push(...fresh.blocks.map(b=>Object.assign({id:id()},b)))
}
function recommendation(rows,result){
  const item=result && Array.isArray(result.items) && result.items[0]
  if(!item || typeof item.reason!=='string' || !item.reason.trim() || !rows.some(c=>c.id===item.blockId))throw Error('云端未选择有效候选，保留本地方案。')
  return {id:item.blockId,explanation:item.reason.trim().slice(0,600)}
}
module.exports={defaults,goals,preferences,candidates,commit,recommendation}
