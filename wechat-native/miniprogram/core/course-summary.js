const review = require('./review')
const {categoryNames} = require('./notices')
const {sourceName} = require('./source-labels')
const labeledOrigin = row => {
  const label = row.sourceLabel && sourceName(row)
  return label ? {id:`label:${row.sourceLabel}`, label} : null
}

const MODES = Object.freeze([
  {id:'notices', label:'通知要点', kind:'notice', question:'从通知原文概括明确发布的事项、变更和适用范围。原文没有的时间或要求不要推断。'},
  {id:'outline', label:'资料提纲', kind:'file', question:'把资料摘录整理为按主题分类的内容提纲，用简短标题和一句说明。只覆盖摘录出现的内容。'},
  {id:'terms', label:'术语速览', kind:'file', question:'提取资料摘录明确定义或解释的术语，每项写术语及释义。没有释义证据则不输出。'},
  {id:'guide', label:'原文导览', kind:'', question:'为当前归档内容制作查阅索引：标注各条原文涉及什么主题、有什么信息值得回查。不要求跨来源关联，也不要添加任务或复习计划。'}
])
const SOURCE_ALL = {id:'', label:'全部来源'}

function noticeOrigin(n) {
  if (n.channelId === 'local-demo') return {id:'demo', label:'本地演示源'}
  return labeledOrigin(n) || (n.channelId ? {id:`channel:${n.channelId}`, label:`采集渠道 · ${n.channelId}`} :
    Array.isArray(n.sources) && n.sources.some(s => s && s.kind === 'screenshot') ? {id:'capture', label:'截图转录'} : {id:'manual', label:'粘贴录入'})
}

// A rule has no section/group ID; equal names (even equal teacher and room)
// cannot establish that two rules share an archive. Follow explicit ownership only.
function archive(state, courseId) {
  const course = state.courses.find(c => c.id === courseId)
  if (!course) throw Error('找不到这门课程，可能已被删除。请返回课表重新选择。')
  const tasks = state.tasks.filter(t => t.courseId === courseId)
  const taskIds = new Set(tasks.map(t => t.id))
  const taskSources = new Set(tasks.map(t => t.sourceId).filter(Boolean))
  const linked = row => row.courseId ? row.courseId === courseId : taskIds.has(row.taskId)
  const notices = state.notices.filter(n => n.courseId ? n.courseId === courseId : linked(n) || taskSources.has(n.id) || n.candidates.some(c => c && linked(c)))
  const files = state.files.filter(linked)
  const date = v => typeof v === 'string' ? v : ''
  const items = notices.map(n => {
    const origin = noticeOrigin(n)
    return {key:`notice:${n.id}`, kind:'notice', tab:n.category === 'material' ? 'file' : 'notice', id:n.id, origin, category:categoryNames[n.category] || '原通知',
      title:n.text.trim().slice(0, 88) + (n.text.trim().length > 88 ? '…' : ''), date:date(n.createdAt)}
  }).concat(files.map(f => ({key:`file:${f.id}`, kind:'file', tab:'file', id:f.id, title:f.name, detached:!!f.detached,
    origin:labeledOrigin(f) || (f.detached ? {id:'detached', label:'迁移摘录'} : {id:'file', label:'本机资料'}),
    excerptCount:review.entries(state,f.id).length, date:date(f.createdAt)})))
  items.sort((a,b) => b.date.localeCompare(a.date))
  const choices = [SOURCE_ALL, ...new Map(items.map(i => [i.origin.id, i.origin])).values()]
  const nameKey = v => v.trim().replace(/\s+/g,' ')
  const sameName = state.courses.some(c => c.id !== courseId && nameKey(c.name) === nameKey(course.name))
  return {course,tasks,notices,files,items,choices,sameName}
}

const NOTICE_CHUNK = 3999 // Allow moving a boundary back one code unit without exceeding 4000.
function noticePart(text, index) {
  const from = index * NOTICE_CHUNK
  const boundary = n => /[\uDC00-\uDFFF]/.test(text.charAt(n)) ? n-1 : n
  return text.slice(boundary(from),boundary(from + NOTICE_CHUNK))
}
const validText = (s,max) => typeof s === 'string' && s.length <= max && !!s.trim() && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s)
const modeFor = id => MODES.find(m => m.id === id)

function scope(state,courseId,filter,modeId) {
  const mode = modeFor(modeId)
  if (!mode) throw Error('不支持的摘要方式。')
  const a = archive(state,courseId)
  const groups = a.items.filter(i => (!filter || i.origin.id === filter) && (!mode.kind || i.tab === mode.kind)).map(i => {
    if (i.kind === 'notice') {
      const n = a.notices.find(row => row.id === i.id)
      return {count:Math.ceil(n.text.length/NOTICE_CHUNK), row:p => ({kind:'notice',recordId:n.id, part:p, original:n.text, text:noticePart(n.text,p), origin:i.origin.id})}
    }
    const f = a.files.find(row => row.id === i.id), entries = review.entries(state,f.id)
    return {count:entries.length,row:p => ({kind:'file',recordId:f.id,sourceKey:review.signature(f),excerptId:entries[p].id,page:entries[p].page,text:entries[p].text,origin:i.origin.id})}
  }).filter(g => g.count)
  const rows = []; let chars = 0, partial = false
  // Visit each record before taking a second segment from the same record.
  for (let i=0;groups.some(g => i < g.count);i++) {
    for (const g of groups) {
      if (i >= g.count) continue
      if (rows.length >= 12 || chars >= 8000) { partial = true; break }
      const r = g.row(i)
      if (!validText(r.text,4000) || (r.kind === 'file' && !validText(r.page,40)) || chars + r.text.length > 8000) { partial = true; continue }
      rows.push({...r,id:`r${rows.length+1}`}); chars += r.text.length
    }
    if (rows.length >= 12 || chars >= 8000) {
      partial = partial || groups.some(g => i + 1 < g.count)
      break
    }
  }
  if (!rows.length) throw Error('当前筛选没有可用原文。资料摘要仅使用已有带位置摘录；请先保存摘录或切换来源。')
  const question = mode.question + '每一项都必须引用同一来源中的逐字原文，不自行写页码；证据不足请返回空列表。'
  return {courseId,filter,modeId,rows,chars,partial,question}
}

function payload(snap) { return {question:snap.question,sources:snap.rows.map(({id,text}) => ({id,text}))} }

function verifySources(state,snap) {
  const a = archive(state,snap.courseId), live = new Map(), mode = modeFor(snap.modeId)
  for (const r of snap.rows) {
    const item = a.items.find(i => i.id === r.recordId && i.kind === r.kind)
    if (!item || item.origin.id !== r.origin || (mode.kind && item.tab !== mode.kind)) throw Error('原文来源已变更，请重新生成摘要。')
    if (r.kind === 'file') {
      const f = a.files.find(f => f.id === r.recordId)
      const e = review.entries(state,f.id).find(e => e.id === r.excerptId)
      if (!e || review.signature(f) !== r.sourceKey || e.page !== r.page || e.text !== r.text) throw Error('原摘录已变更，请重新生成摘要。')
      live.set(r.id,{kind:r.kind,recordId:r.recordId,excerptId:r.excerptId,name:f.name,location:r.page})
    } else {
      const n = a.notices.find(n => n.id === r.recordId)
      if (n.text !== r.original || noticePart(n.text,r.part) !== r.text) throw Error('通知原文已变更，请重新生成摘要。')
      live.set(r.id,{kind:r.kind,recordId:r.recordId,name:item.origin.label+' · '+item.category,
        location:n.text.length > 4000 ? `通知原文 · 第 ${r.part+1} 段` : '通知原文'})
    }
  }
  return live
}

function answers(state,snap,result) {
  const live = verifySources(state,snap)
  if (!result || !Array.isArray(result.items) || result.items.length > 12) throw Error('摘要格式不正确，无法核验。')
  return result.items.map((item,index) => {
    const sent = item && snap.rows.find(r => r.id === item.sourceId)
    if (!sent || !validText(item.quote,500) || !sent.text.includes(item.quote)) throw Error('引用与已发送原文不符，无法核验。')
    if (!validText(item.answer,800) || /第\s*[零一二三四五六七八九十百千\d]+\s*页|\b(?:p\.|page\s+)\s*\d/i.test(item.answer)) throw Error('摘要内容不符合要求，请以原文和本地引用位置为准。')
    return {...live.get(sent.id),id:`answer-${index}`,quote:item.quote,answer:item.answer}
  })
}

module.exports = {MODES,SOURCE_ALL,archive,scope,payload,verifySources,answers,modeFor}
