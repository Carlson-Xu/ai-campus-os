const review=require('./review')
const evidence=require('./study-evidence')
const action=/提交|上交|交作业|缴费|报名|截止|考试|测验|答辩|签到|参加|开会|会议|复习|预习|完成|领取|归还|提醒|交付|报告会|deadline|submit|exam\b/i
function actionable(s){return action.test(s) && !/不用|不必|无需|无须|取消|作废|不再|已完成|已提交|已截止/.test(s)}
function validDate(s){
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false
  const [y,m,d]=s.split('-').map(Number),v=new Date(y,m-1,d,12)
  return y>=1000 && v.getFullYear()===y && v.getMonth()===m-1 && v.getDate()===d
}
function validTime(s){return typeof s==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)}
const pad=n=>('0'+n).slice(-2)
function datesFrom(quote){
  const dates=quote.match(/\d{4}(?:-\d{1,2}-\d{1,2}|\/\d{1,2}\/\d{1,2}|年\d{1,2}月\d{1,2}日)/g)||[]
  const rest=quote.replace(dates[0]||'','')
  const ambiguous=/明天|后天|今天|本周|这周|下周|周[一二三四五六日天]|星期|下月|月底|月末|\d{1,2}月\d|\d{1,2}[-/]\d{1,2}/.test(rest)
  const numbers=dates.length===1 && !ambiguous && dates[0].match(/\d+/g)
  const date=numbers ? `${numbers[0]}-${pad(numbers[1])}-${pad(numbers[2])}` : ''
  const times=quote.match(/\d{1,2}[:：]\d{2}/g)||[], time=times.length===1?times[0].replace('：',':').padStart(5,'0'):''
  return {date:validDate(date)?date:'',time:validDate(date)&&validTime(time)&&!/上午|下午|凌晨|晚上|中午|傍晚|点钟|\d点|\b(?:am|pm)\b/i.test(quote)?time:''}
}
function supported(text,quote){
  // Never accept a model substring that cuts off a preceding negation (e.g. 无需提交).
  const index=text.indexOf(quote)
  if(index<0 || !actionable(quote))return false
  const preceding=text.slice(0,index).split(/[\r\n。！？；;]/).pop()
  const following=text.slice(index+quote.length).split(/[\r\n。！？；;]/)[0]
  return actionable(preceding+quote+(/[\r\n。！？；;]$/.test(quote)?'':following))
}
function candidate(state,snapshot,item){
  const ref=evidence.resolve(state,snapshot,item)
  const original=snapshot.rows.find(r=>r.id===ref.excerptId)
  if(!supported(original.text,ref.quote) || ref.quote.length>400 || typeof item.title!=='string' || !item.title.trim())return null
  return {...ref,title:item.title.trim().slice(0,120),...datesFrom(ref.quote),allDay:false}
}
function modelCandidates(state,snapshot,result){
  if(!result || !Array.isArray(result.items))throw Error('候选格式不正确。')
  return result.items.map(i=>candidate(state,snapshot,i)).filter(Boolean)
}
function offlineCandidates(state,snapshot){
  const items=[]
  for(const s of snapshot.rows){for(const line of s.text.split(/[\r\n。！？；;]+/)){
    const quote=line.trim();if(!quote||quote.length>400||!actionable(quote))continue
    items.push({sourceId:s.id,quote,title:quote.slice(0,120)});if(items.length===12)return modelCandidates(state,snapshot,{items})
  }}
  return modelCandidates(state,snapshot,{items})
}
function confirm(state,c,id,now=new Date()){
  const file=review.source(state,c.fileId), rows=review.entries(state,c.fileId).filter(r=>r.id===c.excerptId)
  if(!file || review.signature(file)!==c.sourceKey || rows.length!==1 || rows[0].page!==c.page || typeof c.quote!=='string' || !c.quote.trim() || c.quote.length>400 || !supported(rows[0].text,c.quote))throw Error('来源已变更或缺少行动证据，请重新提取。')
  const title=typeof c.title==='string'?c.title.trim():''
  if(!title||title.length>120)throw Error('请填写 1–120 字提醒标题。')
  if(!validDate(c.date)||(!c.allDay&&!validTime(c.time)))throw Error('请选择具体日期、时间，或明确选择全天。')
  const time=c.allDay?'':c.time, list=state.reminders||(state.reminders=[])
  if(list.length>=300)throw Error('最多可保存 300 条提醒。')
  if(!id||list.some(r=>r.id===id || (r.status==='pending' && r.fileId===c.fileId && r.excerptId===c.excerptId && r.quote===c.quote && r.date===c.date && r.time===time)))throw Error('这条提醒已存在。')
  list.unshift({id,title,date:c.date,time,status:'pending',fileId:c.fileId,sourceKey:c.sourceKey,excerptId:c.excerptId,page:c.page,quote:c.quote,createdAt:now.toISOString()})
}
function changeStatus(state,id,status){
  if(!['done','cancelled'].includes(status))throw Error('无效状态。')
  const r=(state.reminders||[]).find(r=>r.id===id)
  if(!r||r.status!=='pending')throw Error('这条提醒已处理或不存在。')
  r.status=status
}
function homeReminders(state,now=new Date()){
  const today=`${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`
  const rows=(state.reminders||[]).filter(r=>r.status==='pending' && validDate(r.date)).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))
  return {overdue:rows.filter(r=>r.date<today),today:rows.filter(r=>r.date===today)}
}
module.exports={datesFrom,validDate,validTime,offlineCandidates,modelCandidates,confirm,changeStatus,homeReminders}
