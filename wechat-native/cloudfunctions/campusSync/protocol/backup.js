'use strict'
const store = require('./store')
const {signature} = require('./review')
const {validSourceLabel} = require('./source-labels')
const FORMAT = 'ai-campus-os/learning-records', LIMIT = 4 * 1024 * 1024
// The wire format is an allowlist, not a database dump. No incoming field is a filesystem capability.
const schemas = {
  settings: 'termStart:s weeks:n sleepStart:s sleepEnd:s reminders:b periods:h?',
  period: 'start:s end:s',
  courses: 'id:i name:s weekday:n start:s end:s from:n to:n parity:s teacher:s location:s',
  courseExceptions: 'id:i courseId:s fromDate:s toDate:s start:s end:s',
  tasks: 'id:i title:s done:b due:s minutes:n? notes:s? courseId:s? priority:s? sourceId:s? kind:s? selfStudy:b?',
  blocks: 'id:i title:s date:s start:s end:s kind:s taskId:s? engine:s? movable:b? courseId:i? sourceDate:s? courseName:s? room:s?',
  flexWindows: 'id:i courseId:i sourceDate:s date:s start:s end:s',
  notices: 'id:i text:s createdAt:s method:s candidates:a sources:p? category:s? courseId:s? classifiedBy:s? channelId:s? eventId:s? sourceLabel:s?',
  pictures: 'kind:s id:i name:s size:n',
  candidates: 'id:i title:s due:s notes:s? taskId:s dismissed:b edited:b? minutes:n? courseId:s? priority:s? kind:s?',
  reminders: 'id:i title:s date:s time:s status:s excerptId:s page:s quote:s createdAt:s',
  excerpts: 'id:i source:i page:s text:s', sources:'id:i name:s sourceLabel:s?'
}
const keys = ['courses','courseExceptions','tasks','blocks','notices']
function check(ok, msg) { if (!ok) throw Error(msg || '备份格式无效，原数据未更改。') }
function record(v, schema, strict) {
  check(v && typeof v === 'object' && !Array.isArray(v)); const result = {}, fields = schemas[schema].split(' ')
  for (const spec of fields) {
    const [key,type] = spec.split(':'), x = v[key]; if (x === undefined && type.endsWith('?')) continue
    switch(type[0]) {
      case 's': check(typeof x === 'string'); break
      case 'i': check(typeof x === 'string' && x.length && x.length <= 200); break
      case 'b': check(typeof x === 'boolean'); break
      case 'n': check(Number.isSafeInteger(x)); break
      case 'h': {
        check(Array.isArray(x) && x.length <= 24,'节次不得超过 24 节。');let previous=''
        result[key]=x.map(item=>{const row=record(item,'period',strict), time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;check(time.test(row.start) && time.test(row.end) && row.start>=previous && row.start<row.end,'节次时间无效、重叠或顺序不正确。');previous=row.end;return row});continue
      }
      case 'p': result[key] = list(x,'pictures',strict); check(result[key].every(f=>f.kind === 'screenshot' && f.size >= 0)); continue
      case 'a': result[key] = list(x,'candidates',strict); continue
    }
    result[key] = x
  }
  if ((schema==='tasks' || schema==='candidates') && result.kind!==undefined) check(['task','reminder'].includes(result.kind),'任务类型无效。')
  if (result.sourceLabel!==undefined) check(validSourceLabel(result.sourceLabel) && !result.channelId && !result.eventId,'手动来源标签无效。')
  if (schema==='notices') {
    if (result.category!==undefined) check(['task','course','material','notice','other'].includes(result.category),'通知分类无效。')
    if (result.classifiedBy!==undefined) check(['rules','ai','manual'].includes(result.classifiedBy),'分类来源无效。')
    // Source identity binds to the immutable demo event body, not just a caller-supplied label.
    if (result.channelId!==undefined || result.eventId!==undefined) check(result.channelId==='local-demo' && result.eventId==='sample-db-report-v1' && result.text==='【本地演示】数据库实验报告周五晚上八点前交，下周二带纸质版。' && !result.sources,'不支持的采集来源或演示原文。')
  }
  if (schema==='reminders') store.validateReminder({...result,fileId:'',sourceKey:''})
  if (strict) check(Object.keys(v).length === Object.keys(result).length, '备份有未知字段或路径，已拒绝导入。')
  return result
}
function list(v,key,strict) {
  check(Array.isArray(v)); const seen = new Set(), events = new Set()
  if (key==='reminders') check(v.length<=300,'提醒条数超过 300。')
  return v.map(x => {
    const row = record(x,key,strict); check(!seen.has(row.id),'备份有重复编号。'); seen.add(row.id)
    if (key==='notices' && row.eventId) {check(!events.has(row.eventId),'备份有重复演示事件。');events.add(row.eventId)}
    return row
  })
}
function encode(s) {
  s = store.validate(store.migrate(s))
  const packet = {format:FORMAT,version:1,settings:record(s.settings,'settings'),sources:[],excerpts:[]}
  if (s.flexWindows.length) packet.flexWindows=list(s.flexWindows,'flexWindows',false)
  if (Object.prototype.hasOwnProperty.call(s,'learningProfileMarkdown')) packet.learningProfileMarkdown=s.learningProfileMarkdown
  for (const key of keys) packet[key] = list(s[key],key,false)
  const refs = new Map(), files = new Map(s.files.map(f=>[f.id,f]))
  for (const e of s.excerpts) {
    const f = files.get(e.fileId), verified = f && e.sourceKey === signature(f)
    const grouping = verified ? f.id : 'orphan:'+JSON.stringify([e.id])
    // Keep unverifiable excerpts as explicitly unattributed rather than guessing their origin.
    const bucket = JSON.stringify([!!verified,grouping]); let ref = refs.get(bucket)
    if (!ref) {ref = 's'+packet.sources.length; refs.set(bucket,ref);packet.sources.push({id:ref,name:verified ? f.name : '来源无法核验',...(verified && validSourceLabel(f.sourceLabel)?{sourceLabel:f.sourceLabel}:{})})}
    packet.excerpts.push(record({id:e.id,source:ref,page:e.page,text:e.text},'excerpts'))
  }
  // A transport excerptId is a reference, never a device signature or a file capability.
  const excerpts = new Map(s.excerpts.map(e=>[e.id,e]))
  if (s.reminders.length) packet.reminders = s.reminders.map(r=>{
    const e = excerpts.get(r.excerptId), f = files.get(r.fileId)
    const linked = f && e && e.fileId===f.id && r.sourceKey===signature(f) && e.sourceKey===r.sourceKey && e.page===r.page && e.text.includes(r.quote)
    return record({...r,excerptId:linked ? e.id : ''},'reminders')
  })
  return JSON.stringify(packet)
}
function decode(text) {
  check(typeof text === 'string' && text.length <= LIMIT,'备份过大或不是文本。')
  let p; try { p = JSON.parse(text.replace(/^\uFEFF/,'')) } catch (_) { throw Error('不是有效的 JSON，请选择完整的学习记录备份。') }
  check(p && p.format === FORMAT && p.version === 1,'不是受支持的学习记录备份。损坏原文不能直接导入。')
  const out = {settings:record(p.settings,'settings',true)}
  for (const key of [...keys,'sources','excerpts']) out[key] = list(p[key],key,true)
  if (Object.prototype.hasOwnProperty.call(p,'flexWindows')) out.flexWindows=list(p.flexWindows,'flexWindows',true)
  if (Object.prototype.hasOwnProperty.call(p,'learningProfileMarkdown')) {
    store.validateProfile(p.learningProfileMarkdown);out.learningProfileMarkdown=p.learningProfileMarkdown
  }
  if (Object.prototype.hasOwnProperty.call(p,'reminders')) out.reminders=list(p.reminders,'reminders',true)
  check(Object.keys(p).length === Object.keys(out).length + 2,'备份有未知内容，已拒绝导入。')
  const refs = new Set(out.sources.map(f=>f.id)), used = new Set(); let chars=0
  for (const e of out.excerpts) {check(refs.has(e.source) && e.text.trim() && e.text.length <= 4000 && e.page.trim() && e.page.length <= 40,'摘录或来源无效。');used.add(e.source);chars+=e.text.length}
  check(used.size === refs.size && out.excerpts.length <= 300 && chars <= 120000,'摘录来源或数量超出范围。')
  const excerpts = new Map(out.excerpts.map(e=>[e.id,e]))
  for (const r of out.reminders || []) {
    const e = excerpts.get(r.excerptId)
    check(!r.excerptId || (e && e.page===r.page && e.text.includes(r.quote)),'提醒引用与摘录不符。')
  }
  const draft = store.initial(); for (const key of ['settings',...keys]) draft[key] = out[key];draft.flexWindows=out.flexWindows || [];store.validate(draft)
  return out
}
function restore(text, local) {
  const p = decode(text), result = store.initial()
  for (const k of ['settings',...keys]) result[k] = p[k]
  // Missing authorizations mean no permissions. Never merge local grants into an older timetable.
  result.flexWindows=p.flexWindows || []
  // Old backups (and every cloud snapshot) predate or deliberately omit the private profile.
  if (Object.prototype.hasOwnProperty.call(p,'learningProfileMarkdown')) result.learningProfileMarkdown=p.learningProfileMarkdown
  else if (Object.prototype.hasOwnProperty.call(local,'learningProfileMarkdown')) result.learningProfileMarkdown=local.learningProfileMarkdown
  for (const n of result.notices) if (n.sources) n.sources = n.sources.map(f=>Object.assign({},f,{path:''}))
  // Never bind a restored excerpt to a same-named (or same-id) local document.
  result.files = local.files.filter(f=>!f.detached).map(f=>Object.assign({},f,{courseId:'',taskId:''}))
  const ids = new Set(result.files.map(f=>f.id)), refs = new Map(); let seq=0
  for (const src of p.sources) {
    let id; do {id='backup-source-'+(++seq)} while(ids.has(id)); ids.add(id)
    const f = {id,name:src.name,path:'',createdAt:'',size:0,courseId:'',taskId:'',detached:true,...(src.sourceLabel?{sourceLabel:src.sourceLabel}:{})};refs.set(src.id,f);result.files.push(f)
  }
  result.excerpts = p.excerpts.map(e=>{const f=refs.get(e.source);return {id:e.id,fileId:f.id,sourceKey:signature(f),page:e.page,text:e.text}})
  const excerpts = new Map(result.excerpts.map(e=>[e.id,e]))
  result.reminders = (p.reminders || []).map(r=>{
    const e=excerpts.get(r.excerptId)
    return {...r,fileId:e ? e.fileId : '',sourceKey:e ? e.sourceKey : ''}
  })
  return store.validate(result)
}
module.exports = {encode,decode,restore,LIMIT}
