'use strict'
const {inputOK,outputOK}=require('./habit-contract')
const profile=require('./learning-profile')
const day=['周一','周二','周三','周四','周五','周六','周日']
const oneLine=s=>s.replace(/[\r\n\u0085\u2028\u2029]+/g,' ')
function payload(narrative){const p={narrative};if(!inputOK(p))throw Error('请填写 1–2000 字的叙述。');return p}
function rows(response,narrative){if(!outputOK(response,payload(narrative)))throw Error('建议的原文或时间未通过校验；可改用仅保存原话。');return response.suggestions.map((s,id)=>({...s,id,status:'pending',source:'model'}))}
function original(narrative){payload(narrative);return [{kind:'note',title:oneLine(narrative),quote:narrative,id:0,status:'pending',source:'original'}]}
function markdown(row,narrative){
  if(row.status!=='pending'||!row.quote||!narrative.includes(row.quote))throw Error('原文已变化，请重新预览。')
  if(row.source==='original'){if(row.kind!=='note'||row.quote!==narrative)throw Error('原话已变化。');return '- 习惯：'+oneLine(row.quote)}
  const {kind,quote,title}=row, s={kind,quote,title};if(kind==='busy')Object.assign(s,{weekday:row.weekday,start:row.start,end:row.end})
  if(!outputOK({suggestions:[s]},payload(narrative)))throw Error('请保留有效的原文，并填写 1–100 字的单行说明。')
  return (kind==='busy'?profile.makeRule('avoid',day[row.weekday-1],row.start,row.end)+'\n':'')+'- 习惯：'+oneLine(title)+'（原话：'+oneLine(quote)+'）'
}
function saveConfirmed(state,row,narrative){
  const prev=profile.readMarkdown(state),next=profile.appendLine(prev,markdown(row,narrative))
  if(row.kind==='busy' && profile.preview(next).timeRules.length!==profile.preview(prev).timeRules.length+1)throw Error('现有档案的代码块尚未闭合，请先修订档案再添加规则。')
  state[profile.FIELD]=next
}
module.exports={payload,rows,original,markdown,saveConfirmed}
