'use strict'
const S = require('./schedule')
const WEEKDAYS = ['周一','周二','周三','周四','周五','周六','周日']
const TONES = ['mint','blue','violet','rose','amber','cyan','lime']
const TOP = 14, BOTTOM = 14, SCALE = 1.6 // rpx per actual minute
const clock = n => ('0'+Math.floor(n/60)).slice(-2)+':'+('0'+n%60).slice(-2)

function courseTone(id) {
  let hash = 2166136261
  for (const ch of id) hash = Math.imul(hash ^ ch.codePointAt(0), 16777619)
  return TONES[(hash >>> 0) % TONES.length]
}

// A connected overlap group uses one cell; each occurrence remains available in
// that day's detail list. Adjacent half-open intervals never share a cell.
function groupDay(lessons, at, limit) {
  const groups = []
  for (const lesson of lessons) {
    const a = S.minute(lesson.start), b = S.minute(lesson.end), last = groups[groups.length-1]
    if (last && a < last.b) {
      last.b = Math.max(last.b,b)
      last.count++
    } else {
      groups.push({a,b,key:lesson.key,id:lesson.id,name:lesson.name,location:lesson.location || '',moved:lesson.moved,tone:lesson.tone,count:1})
    }
  }
  return groups.map((group,i) => {
    const {a,b,...cell} = group
    const top = at(a)
    // Give very short events a visible/tappable mark if the next event leaves room.
    // Keep every cell inside the time axis and avoid covering the next one.
    const maxHeight = (groups[i+1] ? at(groups[i+1].a) : at(limit))-top
    const height = Math.min(Math.max(at(b)-top-2,24),maxHeight)
    const time = clock(a)+'–'+clock(b)
    return {...cell,time,top,height,compact:height<65,showMeta:height>=94,
      label:cell.count>1 ? time+' · '+cell.count+' 个重叠课次，查看当日明细' : [cell.name,time,cell.location,cell.moved?'调课':''].filter(Boolean).join(' · ')}
  })
}

function buildWeekGrid(state, picked, today) {
  const startDate = S.shift(picked,1-S.weekday(picked)), settings = state.settings || {}
  const days = WEEKDAYS.map((label,i) => {
    const date = S.shift(startDate,i)
    const lessons = S.occurrences(state,date)
      .filter(c => S.minute(c.start)<S.minute(c.end))
      .map(c => ({...c,key:c.id+'@'+c.sourceDate,tone:courseTone(c.id)}))
    return {date,label,day:Number(date.slice(8)),selected:date===picked,isToday:date===today,weekend:i>=5,lessons}
  })
  const periods = (Array.isArray(settings.periods) ? settings.periods : [])
    .map((p,i) => ({label:'第'+(i+1)+'节',start:p.start,a:S.minute(p.start),b:S.minute(p.end)})).filter(p => p.a<p.b)
  const lessons = days.flatMap(d => d.lessons)
  const bounds = periods.length ? periods : [{a:480,b:1080}]
  const start = Math.floor(Math.min(...bounds.map(p=>p.a),...lessons.map(c=>S.minute(c.start)))/60)*60
  const end = Math.ceil(Math.max(...bounds.map(p=>p.b),...lessons.map(c=>S.minute(c.end)))/60)*60
  const at = minute => TOP+Math.round((minute-start)*SCALE)
  const ticks = []
  for (let m=start; m<end; m+=60) ticks.push({key:clock(m),top:at(m),label:clock(m)})
  // Period labels may be close together. Keep hour labels instead for a crowded
  // custom schedule; in either case the grid is positioned by exact clock time.
  const periodLabels = periods.length && periods.every((p,i) => !i || at(p.a)-at(periods[i-1].a)>=64)
  const labels = periodLabels ? periods.map(p=>({key:p.start,top:at(p.a),label:p.label,time:p.start})) : ticks
  return {
    startDate,endDate:days[6].date,week:S.weekOf(state,picked),count:lessons.length,height:at(end)+BOTTOM,
    labels,ticks:periodLabels ? labels : ticks,
    days:days.map(d=>({...d,cells:groupDay(d.lessons,at,end)}))
  }
}

module.exports = {WEEKDAYS,buildWeekGrid,courseTone}
