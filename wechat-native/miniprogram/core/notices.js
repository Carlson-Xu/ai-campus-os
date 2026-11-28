'use strict'
const {validSourceLabel, sourceName} = require('./source-labels')

function validDue(value) {
  if (value === '') return true
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!m) return false
  const [y, mo, d, h, min] = m.slice(1).map(Number)
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)
  return y >= 1000 && mo >= 1 && mo <= 12 && d >= 1 && d <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1] && h < 24 && min < 60
}
function explicitDue(line) {
  if (/待定|另行通知|暂定|可能|或许|大约|大概|左右|约在|约为|预计|待确认|[？?]|明天|后天|下周|下星期/.test(line)) return ''
  const dates = line.match(/\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}/g) || []
  const times = line.match(/\d{1,2}[:：]\d{2}/g) || []
  if (dates.length !== 1 || times.length !== 1) return ''
  const m = /(?:^|\D)(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})(?:日\s*|[T\s]+)(\d{1,2})[:：](\d{2})(?![\d:：Zz+-])/.exec(line)
  if (!m) return ''
  const p = n => ('0' + n).slice(-2)
  const value = `${m[1]}-${p(m[2])}-${p(m[3])}T${p(m[4])}:${m[5]}`
  return validDue(value) ? value : ''
}
const key = s => String(s || '').trim().replace(/\s+/g, ' ')
const numbered = /^(?:\d+[、.)）]|[一二三四五六七八九十]+、|[（(]\d+[）)])/u
const timedAction = s => /(?:周|星期|礼拜)[一二三四五六日天]|今天|明天|后天|\d+月\d+日|\d{4}[-/.年]\d|\d{1,2}[:：]\d{2}/.test(s) && /提交|上交|前交|交给|交到|带|领取|完成|上传|发送|发放|参加|签到|缴纳|报名|打印|归还|检查|汇报|准备/.test(s)
function pieces(text) {
  const result = []
  for (const sentence of text.split(/(?:\r?\n|[；;。])+/)) {
    const parts = sentence.split(/([，,])/); let current = parts[0].trim()
    for (let i = 1; i < parts.length; i += 2) {
      const next = parts[i+1].trim()
      if ((timedAction(current) && timedAction(next)) || (numbered.test(current) && numbered.test(next))) {
        result.push(current); current = next
      } else current += parts[i] + next
    }
    if (current) result.push(current)
  }
  return result
}
const categoryNames = Object.freeze({ task:'作业任务', course:'课程安排', material:'学习资料', notice:'一般通知', other:'其他' })
const materialWords = /课件|讲义|资料|教材|阅读材料|教学大纲/
const taskWords = /(?:提交|上交|前交|交作业|交报告|交论文|完成|撰写|上传)|(?:作业|实验报告)(?:要求|安排|截止)|请\s*交|复习(?!资料|讲义|材料|课件|指南|提纲)/
const courseWords = /停课|调课|补课|上课|考试|测验|课表|更换教室|答辩/
const importantWords = /重要通知|紧急通知|务必|必须|截止|报名|缴费|缴纳|领取|发材料|签到|返校|集合|参加|携带|带纸质版|带实验报告|准备材料|检查格式/
const publication = /发布(?:于|时间|日期|\s*[：:]|\s*\d{4})|发(?:文|帖)(?:时间|日期)|(?:^|[【\s])发布日期|通知时间|时间戳/
const resourceStatus = /(?:已(?:上传|发布|共享|发放|下发)|供(?:大家)?(?:参考|复习|下载)|请(?:自行)?(?:查阅|查看|下载|参考|收藏))/
const operationalText = line => line.replace(/已(?:经)?(?:上传|提交|上交|完成)|供(?:大家)?(?:参考|复习|下载)/g,'')
function matchingCourses(state, text) { return state.courses.filter(c => c.name && text.includes(c.name)) }
function classifyLocal(state, text) {
  const matched = matchingCourses(state,text)
  // A shared name / several course mentions cannot establish ownership.
  const courseId = matched.length === 1 ? matched[0].id : ''
  const categories=pieces(text).map(line=>{
    if (taskWords.test(operationalText(line))) return 'task'
    if (materialWords.test(line) && (resourceStatus.test(line) || !/停课|调课|补课|更换教室/.test(line))) return 'material'
    if (courseWords.test(line)) return 'course'
    return /作业|实验报告/.test(line) ? 'task' : 'notice'
  })
  const category=['task','course','material'].find(name=>categories.includes(name)) || 'notice'
  return { category, courseId, classifiedBy:'rules' }
}
function candidateKind(line) {
  if (taskWords.test(operationalText(line))) return 'task'
  // Descriptions of resources (e.g. 考试复习资料) aren't course events by themselves.
  if (courseWords.test(line) && (!materialWords.test(line) || /停课|调课|补课|更换教室|考试(?:地点|时间|安排)|参加考试/.test(line))) return 'reminder'
  if (/重要通知|紧急通知/.test(line) && materialWords.test(line) && !importantWords.test(line.replace(/重要通知|紧急通知/g,''))) return ''
  return importantWords.test(line) ? 'reminder' : ''
}
function candidateDue(line) {
  // A publication or bare timestamp can belong to the copied message header, not the action.
  if (publication.test(line) || (/^(?:【[^】]*】\s*)?\d{4}[-/.年]\d/.test(line) && !/截止|前交|之前|以前|前提交/.test(line))) return ''
  return explicitDue(line)
}
function ruleCandidates(text) {
  return pieces(text).flatMap(line => {
    const kind = candidateKind(line)
    return kind ? [{title:line.replace(/^\s*(?:[-•]|\d+[、.)）])\s*/, '').trim() || line,due:candidateDue(line),notes:'',kind}] : []
  })
}
function materialize(rows, id) {
  const seen = new Set()
  return rows.filter(r => { const k = JSON.stringify([key(r.title), r.due]); if (seen.has(k)) return false; seen.add(k); return true }).map(r => Object.assign({}, r, { id: id(), taskId: '', dismissed: false }))
}
function manualFields(state,{sourceLabel='',courseId}={}) {
  if (sourceLabel !== '' && !validSourceLabel(sourceLabel)) throw Error('来源标签无效')
  if (courseId && !state.courses.some(c=>c.id===courseId)) throw Error('课程已变更，请重新选择')
  return {sourceLabel,courseId}
}
function duplicateManual(state,text,{sourceLabel,courseId},except) {
  return state.notices.find(n=>n.id!==except && !n.channelId && (n.sourceLabel||'')===sourceLabel && (courseId===undefined || (n.courseId||'')===courseId) && key(n.text)===key(text))
}
function archiveFields(state,text,{courseId}) {
  const archive=classifyLocal(state,text)
  if (courseId!==undefined) archive.courseId=courseId
  return archive
}
function ingest(state, text, id, source, options) {
  if (typeof text !== 'string' || !text.trim()) throw Error('请先粘贴通知原文')
  const manual = manualFields(state,options)
  const existing = source ? state.notices.find(n => n.channelId === source.channelId && n.eventId === source.eventId) : duplicateManual(state,text,manual)
  if (existing) {
    if (source && existing.text !== text) throw Error('同一来源事件编号对应不同原文，已停止接收')
    return { notice: existing, repeated: true }
  }
  const candidates = materialize(ruleCandidates(text), id)
  const notice = Object.assign({ id: id(), text, createdAt: new Date().toISOString(), method: 'rules', candidates }, archiveFields(state,text,manual))
  if (source) Object.assign(notice,{channelId:source.channelId,eventId:source.eventId})
  else if (manual.sourceLabel) notice.sourceLabel=manual.sourceLabel
  state.notices.unshift(notice)
  return { notice, repeated: false }
}
// Only a newly-created, untouched manual entry belongs to the open composer.
// Updates after a pause replace that entry, not an existing/imported notice.
function saveComposer(state,text,id,owned,options) {
  if (!owned) return ingest(state,text,id,null,options)
  const manual=manualFields(state,options), n=state.notices.find(x=>x.id===owned.id)
  if (!n || n.text!==owned.text || (n.sourceLabel||'')!==(owned.sourceLabel||'') || n.channelId || n.sources || n.classifiedBy!=='rules' || n.method!=='rules' || n.candidates.some(c=>c.edited || c.taskId || c.dismissed)) throw Error('通知已变更，请先开始下一条，原记录未覆盖。')
  if (!text.trim()) throw Error('空原文不会覆盖已保存的通知')
  if (text!==n.text || (n.sourceLabel||'')!==manual.sourceLabel || manual.courseId!==owned.importCourseId) {
    const duplicate=duplicateManual(state,text,manual,n.id)
    if (duplicate) { state.notices.splice(state.notices.indexOf(n),1);return {notice:duplicate,repeated:true} }
    if (text!==n.text) Object.assign(n,{text,candidates:materialize(ruleCandidates(text),id)})
    Object.assign(n,archiveFields(state,text,manual))
    if (manual.sourceLabel) n.sourceLabel=manual.sourceLabel
    else delete n.sourceLabel
  }
  return {notice:n,repeated:false}
}
function applyAI(state, noticeId, rows, id) {
  const notice = state.notices.find(n => n.id === noticeId)
  if (!notice || notice.method !== 'rules' || notice.candidates.some(c => c.taskId || c.dismissed || c.edited)) return false
  if (!Array.isArray(rows) || !rows.length || rows.some(r => !r || typeof r.title !== 'string' || !r.title.trim())) throw Error('云端未返回有效候选')
  const lines = pieces(notice.text).filter(candidateKind)
  if (!lines.length) return false
  // A cloud suggestion is not evidence of a deadline. Require it on the corresponding source line.
  const cleaned = rows.map(r=>{
    const title=r.title.trim(), line=lines.find(line=>line.includes(title))
    return {title, notes:typeof r.notes==='string' ? r.notes : '', kind:(line && candidateKind(line)) || candidateKind(title) || 'reminder', due:line && typeof r.due==='string' && candidateDue(line)===r.due ? r.due : ''}
  })
  notice.candidates = materialize(cleaned, id); notice.method = 'ai'; return true
}
function pendingCount(state) { return (state.notices || []).reduce((n, item) => n + (item.candidates || []).filter(c => !c.taskId && !c.dismissed).length, 0) }
function validateTask(input) {
  const title = String(input.title || '').trim(), due = input.due || '', raw = String(input.minutes == null ? '' : input.minutes).trim(), minutes = Number(raw)
  if (!title) throw Error('任务标题不能为空')
  if (!validDue(due)) throw Error('截止时间请使用 YYYY-MM-DDTHH:mm 或留空')
  if (!/^\d+$/.test(raw || '0') || !Number.isSafeInteger(minutes) || minutes < 0) throw Error('预计耗时须为非负整数分钟')
  const priority = input.priority || 'normal'
  if (!['low','normal','high'].includes(priority)) throw Error('无效优先级')
  return { title, due, minutes, courseId: input.courseId || '', priority, notes: String(input.notes || '').trim() }
}
function confirm(state, noticeId, candidateId, draft, id, allowSimilar) {
  const n = state.notices.find(x => x.id === noticeId), c = n && n.candidates.find(x => x.id === candidateId)
  if (!c || c.dismissed) throw Error('候选项不存在或已忽略')
  if (c.taskId) return { repeated: true, taskId: c.taskId }
  const fields = validateTask(draft)
  if (fields.courseId && !state.courses.some(x => x.id === fields.courseId)) throw Error('课程不存在，请重新选择')
  if (!allowSimilar && state.tasks.some(t => key(t.title) === key(fields.title) && t.due === fields.due)) return { similar: true }
  const task = Object.assign({ id: id(), done: false, sourceId: n.id }, fields)
  if ((draft.kind || c.kind) === 'reminder') task.kind = 'reminder'
  state.tasks.unshift(task); Object.assign(c, fields, { kind:task.kind || 'task', taskId: task.id }); return { taskId: task.id }
}
module.exports = { categoryNames, classifyLocal, matchingCourses, sourceName, saveComposer, validDue, explicitDue, ruleCandidates, ingest, applyAI, pendingCount, validateTask, confirm }
