'use strict'
// Mirrored into the cloud-function deployment unit; parity is checked by tests.
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)
const shape=(o,ks)=>o && typeof o==='object' && !Array.isArray(o) && Object.keys(o).length===ks.length && ks.every(k=>own(o,k))
const text=(s,max)=>typeof s==='string' && !!s.trim() && s.length<=max && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s)
const inputOK=p=>shape(p,['narrative']) && text(p.narrative,2000)
function number(s) {
  if (/^\d+$/.test(s)) return Number(s)
  const ns='零一二三四五六七八九'; s=s.replace(/两/g,'二')
  if (s.length===1 && ns.includes(s)) return ns.indexOf(s)
  const m=/^([一二三四五]?)[十]([一二三四五六七八九]?)$/.exec(s)
  return m?(m[1]?ns.indexOf(m[1]):1)*10+(m[2]?ns.indexOf(m[2]):0):NaN
}
const part='(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上)?'
const digits='[零一二两三四五六七八九十\\d]{1,3}'
const clock=part+'('+digits+')(?:[:：](\\d{2})|[点时](?:(半)|('+digits+')分)?)'
const range=new RegExp('^(?:每(?:个)?)?(?:周|星期|礼拜)([一二三四五六日天])\\s*'+clock+'\\s*(?:到|至|[-—~～])\\s*'+clock+'(?![\\d零一二两三四五六七八九十刻分半点时：:])')
function time(daypart,h,colon,half,minutes) {
  let hour=number(h);const minute=colon?Number(colon):half?30:minutes?number(minutes):0
  if (!Number.isInteger(hour)||hour>23||!Number.isInteger(minute)||minute>59) return ''
  if(daypart) {
    if(hour<1||hour>12) return ''
    if(['下午','傍晚','晚上'].includes(daypart)){if(hour===12)return '';hour+=12}
    else if(daypart==='中午'){if(hour<1||hour>12||(hour>2&&hour<11))return '';if(hour<3)hour+=12}
    else if(hour===12)return ''
  } else if(hour<13&&!colon) return '' // 七点 is not necessarily 07:00.
  return String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0')
}
function groundedBusy(s,narrative) {
  const m=range.exec(s.quote.trim()); if(!m || !s.quote.trim().slice(m[0].length).trim())return false
  // Do not promote a single occurrence, hypothetical or approximate range to a weekly rule.
  const clauses=narrative.split(/[，,。；;！!？?\n]/).filter(x=>x.includes(s.quote.trim()))
  if(!clauses.length||clauses.some(x=>!['','我','我在','我会','我习惯','习惯','通常','固定','每','我每'].includes(x.trim().slice(0,x.trim().indexOf(s.quote.trim()))) || !x.trim().endsWith(s.quote.trim()) || /这周|下周|上周|本周|这次|下次|本次|下个|今天|明天|后天|\d月|\d日|前后|左右|约|大概|可能|偶尔|有时|如果|取消|并非|以后|以前|之前|之后|[点时]多|多钟|不|没|附近|考虑/.test(x)))return false
  return s.weekday==='一二三四五六日'.indexOf(m[1].replace('天','日'))+1 && s.start===time(m[2],m[3],m[4],m[5],m[6]) && s.end===time(m[7]||m[2],m[8],m[9],m[10],m[11]) && !!s.start && !!s.end && s.start<s.end
}
function outputOK(o,p) {
  return inputOK(p) && shape(o,['suggestions']) && Array.isArray(o.suggestions) && o.suggestions.length<=8 && o.suggestions.every(s=>{
    if(!s||!['busy','note','preference'].includes(s.kind)) return false
    const busy=s.kind==='busy';return shape(s,busy?['kind','quote','title','weekday','start','end']:['kind','quote','title']) && text(s.title,100) && !/[\r\n\u2028\u2029]/.test(s.title) && text(s.quote,500) && p.narrative.includes(s.quote) && (!busy||groundedBusy(s,p.narrative))
  })
}
module.exports={inputOK,outputOK}
