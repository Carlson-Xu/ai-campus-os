'use strict'

// Calendar arithmetic uses UTC day numbers, never elapsed local hours (DST).
const DAY = 86400000
const pad = n => ('0' + n).slice(-2)
function day(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return NaN
  const t = Date.parse(s + 'T00:00:00Z')
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s ? t / DAY : NaN
}
function shift(s, n) { return new Date((day(s) + n) * DAY).toISOString().slice(0, 10) }
function weekday(s) { return ((day(s) + 3) % 7 + 7) % 7 + 1 }
function localDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) }
function minute(s) { return typeof s === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : NaN }
const clock = n => pad(Math.floor(n / 60)) + ':' + pad(n % 60)
function weekOf(state, date) {
  const cfg = state.settings || {}, n = Math.floor((day(date) - day(cfg.termStart)) / 7) + 1
  return weekday(cfg.termStart) === 1 && n >= 1 && n <= (cfg.weeks || 20) ? n : 0
}
function matches(c, date, w) {
  return w && weekday(date) === c.weekday && w >= c.from && w <= c.to && (c.parity === 'all' || c.parity === (w % 2 ? 'odd' : 'even'))
}
function occurrences(state, date) {
  if (!Number.isFinite(day(date)) || weekday((state.settings || {}).termStart) !== 1) return []
  const exceptions = state.courseExceptions || [], w = weekOf(state, date), out = []
  for (const c of state.courses || []) {
    const changes = exceptions.filter(x => x.courseId === c.id)
    if (matches(c, date, w) && !changes.some(x => x.fromDate === date)) out.push(Object.assign({}, c, {date, sourceDate:date, week:w, moved:false}))
    for (const x of changes) {
      const sw = weekOf(state, x.fromDate)
      if (x.toDate === date && matches(c, x.fromDate, sw)) out.push(Object.assign({}, c, {date, sourceDate:x.fromDate, week:sw, moved:true, start:x.start || c.start, end:x.end || c.end}))
    }
  }
  return out.sort((a,b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.name.localeCompare(b.name))
}
// All intervals are half-open, so back-to-back commitments are allowed.
function occupied(state, date) {
  const ranges = [], cfg = state.settings || {}
  const push = (a,b,title) => { if (a < b) ranges.push({a,b,title}) }
  for (const c of occurrences(state, date)) push(minute(c.start),minute(c.end),c.name)
  for (const b of state.blocks || []) if (b.date === date) push(minute(b.start),minute(b.end),b.title)
  const a = minute(cfg.sleepStart || '23:00'), b = minute(cfg.sleepEnd || '07:00')
  if (a >= b) { push(a,1440,'睡眠'); push(0,b,'睡眠') } else push(a,b,'睡眠')
  return ranges.sort((x,y) => x.a-y.a || x.b-y.b)
}
function conflicts(state, block) {
  const a = minute(block.start), b = minute(block.end)
  if (!Number.isFinite(day(block.date)) || !(a < b)) return ['日期或起止时间无效']
  return occupied(state,block.date).filter(r => a < r.b && b > r.a).map(r => r.title)
}
// A deterministic, single-day preview. Earlier deadlines have priority; already
// allocated task minutes (including manual blocks on other days) are preserved.
function suggest(state, date, earliest) {
  if (!Number.isFinite(day(date)) || weekday((state.settings || {}).termStart) !== 1) return []
  const ranges = occupied(state,date), gaps = []
  let cursor = Math.max(0,earliest || 0)
  for (const r of ranges) { if (r.a > cursor) gaps.push([cursor,r.a]); cursor = Math.max(cursor,r.b) }
  if (cursor < 1439) gaps.push([cursor,1439]) // end must be representable as HH:mm
  const tasks = (state.tasks || []).filter(t => !t.done).sort((a,b) => Number(!a.due)-Number(!b.due) || String(a.due).localeCompare(String(b.due)) || String(a.id).localeCompare(String(b.id)))
  const out = []
  for (const task of tasks) {
    const dueDay = task.due && task.due.slice(0,10)
    if (dueDay && dueDay < date) continue
    const limit = dueDay === date ? minute(task.due.slice(11)) : 1439
    let left = task.minutes - (state.blocks || []).filter(b => b.taskId === task.id).reduce((n,b) => n + minute(b.end)-minute(b.start),0)
    for (const gap of gaps) {
      const len = Math.min(left, Math.min(limit,gap[1])-gap[0]); if (!(len > 0)) continue
      out.push({title:task.title,date,start:clock(gap[0]),end:clock(gap[0]+len),kind:'study',taskId:task.id}); gap[0] += len; left -= len
      if (!left) break
    }
  }
  return out
}
function validatePeriods(rows){
  if (!Array.isArray(rows) || rows.length>24) throw Error('最多配置 24 节课。')
  let end=0
  for(const p of rows){const a=minute(p.start),b=minute(p.end);if(!(end<=a && a<b))throw Error('节次须按时间排列，不能重叠或跨天。');end=b}
  return rows
}
// Report the first conflict introduced by a course, including actual moved dates.
function courseConflict(state,id,onlyDate){
  const c=state.courses.find(v=>v.id===id);if(!c || weekday(state.settings.termStart)!==1)return ''
  const dates=onlyDate?[onlyDate]:[]
  if(!onlyDate){for(let w=Math.max(1,c.from);w<=Math.min(c.to,state.settings.weeks);w++)dates.push(shift(state.settings.termStart,(w-1)*7+c.weekday-1));for(const x of state.courseExceptions||[])if(x.courseId===id && x.toDate)dates.push(x.toDate)}
  const other=Object.assign({},state,{courses:state.courses.filter(v=>v.id!==id)})
  for(const date of dates){const actual=occurrences(state,date).filter(v=>v.id===id);for(const x of actual){const hits=conflicts(other,x);if(actual.some(y=>x!==y && x.start<y.end && y.start<x.end))hits.push('本课其他课次');if(hits.length)return date+' '+hits.join('、')}}
  return ''
}
module.exports = {day, shift, weekday, localDate, minute, weekOf, occurrences, occupied, conflicts, suggest, validatePeriods, courseConflict}
