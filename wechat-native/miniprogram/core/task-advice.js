'use strict'
const {validDue}=require('./notices')
const levels={high:'高',normal:'普通',low:'低'}
function localAdvice(t,now=new Date()) {
  let priority=t.priority||'normal',summary='没有可核验的临期信息，保留当前优先级。'
  if(t.due && validDue(t.due)){
    const [y,m,d,h,min]=t.due.split(/[-T:]/).map(Number), left=new Date(y,m-1,d,h,min).getTime()-now.getTime()
    if(left<=86400000){priority='high';summary=left<=0?'已到截止时间：先核对能否补交，再决定是否继续。':'距截止不足一天，建议优先处理。'}
    else summary='距截止尚有一天以上，保留现有优先级。'
  }
  return {origin:'本地规则',priority,summary,steps:[t.minutes?'在计划页按可用时段分配剩余工作。':'先估算完成任务所需分钟，再到计划页安排。']}
}
function cloudAdvice(r){
  const priorities={high:'high',medium:'normal',low:'low'}
  if(!r||!Object.prototype.hasOwnProperty.call(priorities,r.priority)||typeof r.summary!=='string'||!r.summary.trim()||!Array.isArray(r.steps)||!r.steps.every(s=>typeof s==='string'&&s.trim()))throw Error('云端任务建议格式无效')
  return {origin:'云端 AI',priority:priorities[r.priority],summary:r.summary.trim().slice(0,600),steps:r.steps.slice(0,6).map(s=>s.trim().slice(0,240))}
}
function payload(t){return {purpose:'task',text:JSON.stringify({title:t.title.slice(0,500),notes:(t.notes||'').slice(0,1100),due:t.due,minutes:t.minutes,priority:t.priority}).slice(0,4000)}}
function apply(s,before,advice){
  const t=s.tasks.find(v=>v.id===before.id);if(!t||t.done||JSON.stringify(t)!==JSON.stringify(before))throw Error('任务已变化，请重新分析。')
  if(!Object.prototype.hasOwnProperty.call(levels,advice.priority))throw Error('优先级无效')
  const note='【'+advice.origin+'建议】'+[advice.summary,...advice.steps.map((x,i)=>(i+1)+'. '+x)].join('\n')
  if(!(t.notes||'').split('\n\n').includes(note))t.notes=t.notes?t.notes+'\n\n'+note:note
  t.priority=advice.priority
}
module.exports={localAdvice,cloudAdvice,payload,apply,levels}
