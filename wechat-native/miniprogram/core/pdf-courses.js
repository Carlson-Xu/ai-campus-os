'use strict'
const S=require('./schedule')
const parities=['all','odd','even']
function drafts(rows, periods=[]) {
  return rows.map((r,i)=>Object.assign({},r,{key:String(i),selected:false,start:r.start || (periods[r.periodStart-1]||{}).start || '',end:r.end || (periods[r.periodEnd-1]||{}).end || '',parityIndex:parities.indexOf(r.parity)}))
}
function addReviewed(state,rows,id) {
  const selected=rows.filter(r=>r.selected)
  if(!selected.length || selected.length>80) throw Error('请选中 1–80 条已复核的课程。')
  if(S.weekday(state.settings.termStart)!==1) throw Error('请先返回课表设置学期第一周的周一，再导入。')
  const next=Object.assign({},state,{courses:state.courses.slice()})
  for(const r of selected){
    const c={id:id(),name:r.name.trim(),location:r.location.trim(),teacher:r.teacher.trim(),weekday:Number(r.weekday),start:r.start,end:r.end,from:Number(r.from),to:Number(r.to),parity:r.parity}
    if(!c.name || !Number.isInteger(c.weekday) || c.weekday<1 || c.weekday>7 || !parities.includes(c.parity) || !(S.minute(c.start)<S.minute(c.end)) || !Number.isInteger(c.from)|| !Number.isInteger(c.to)|| c.from<1 || c.to<c.from || c.to>state.settings.weeks || (c.from===c.to && c.parity=== (c.from%2?'even':'odd'))) throw Error('第 '+(Number(r.key)+1)+' 条：请核对名称、星期、时间与有效周次。')
    next.courses.push(c)
    const hit=S.courseConflict(next,c.id)
    if(hit)throw Error(c.name+' 与已有课程或安排冲突：'+hit+'。本次未导入。')
  }
  state.courses=next.courses
  return selected.length
}
module.exports={parities,drafts,addReviewed}
