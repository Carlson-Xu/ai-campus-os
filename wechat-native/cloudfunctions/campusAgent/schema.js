'use strict'
const {fail} = require('./gateway-runtime')
const guard = (ok,code='INPUT') => {if(!ok) fail(code)}
const object = (o,fields) => o !== null && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length === fields.length && fields.every(f=>Object.hasOwn(o,f))
const text = (s,max,allowEmpty=false) => typeof s === 'string' && s.length <= max && (allowEmpty || !!s.trim()) && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s)
const list = (v,n) => Array.isArray(v) && v.length <= n
const unique = ids => new Set(ids).size === ids.length
const habit = require('./habit-schema')
const modes = ['ocr','classify','plan','review','remind','habit']
const minutes = n => Number.isInteger(n) && n >= 0 && n <= 100000
const categories = ['task','course','material','notice','other']
function dimensions(b,mime) {
  if(mime === 'image/png') {
    if(b.length >= 33 && b.subarray(0,8).toString('hex') === '89504e470d0a1a0a' && b.readUInt32BE(8)===13 && b.toString('ascii',12,16)==='IHDR') return [b.readUInt32BE(16),b.readUInt32BE(20)]
  } else if(b.length >= 4 && b.readUInt16BE(0)===0xffd8) {
    for(let p=2;p+4<=b.length;) {
      if(b[p++]!==0xff) break
      while(b[p]===0xff) p++
      const m=b[p++]; if(m===0xda || m===0xd9 || p+2>b.length) break
      const n=b.readUInt16BE(p); if(n<2 || p+n>b.length) break
      if([0xc0,0xc1,0xc2].includes(m) && n>=8) return [b.readUInt16BE(p+5),b.readUInt16BE(p+3)]
      p+=n
    }
  }
  return [0,0]
}
function input(event) {
  guard(object(event,['mode','payload']) && modes.includes(event.mode))
  const {mode,payload:p}=event
  if(mode==='ocr') {
    const max=1024*1024
    guard(object(p,['mimeType','base64']) && ['image/jpeg','image/png'].includes(p.mimeType) && typeof p.base64==='string' && p.base64.length>0 && p.base64.length<=4*Math.ceil(max/3))
    const b=Buffer.from(p.base64,'base64'); guard(b.length<=max && b.toString('base64')===p.base64)
    const [w,h]=dimensions(b,p.mimeType); guard(w>0 && h>0 && w<=8192 && h<=8192 && w*h<=16000000)
  } else if(mode==='classify') {
    guard(object(p,['purpose','text']) && ['task','archive'].includes(p.purpose) && text(p.text,4000))
  } else if(mode==='plan') {
    const extended = p && Object.hasOwn(p,'planning')
    const fields = extended ? ['goal','blocks','planning'] : ['goal','blocks']
    if (p && Object.hasOwn(p,'selectedMarkdown')) {fields.push('selectedMarkdown'); guard(text(p.selectedMarkdown,2000))}
    guard(object(p,fields) && text(p.goal,2000) && list(p.blocks,32) && (extended || p.blocks.length>0) && p.blocks.every(b=>object(b,['id','label']) && text(b.id,80) && text(b.label,240)) && unique(p.blocks.map(b=>b.id)))
    if (extended) guard(object(p.planning,['requiredMinutes','availableMinutes']) && minutes(p.planning.requiredMinutes) && minutes(p.planning.availableMinutes))
  } else if(mode==='habit') {
    habit.validateInput(p)
  } else {
    guard(object(p,mode==='review'?['question','sources']:['sources']) && (mode!=='review' || text(p.question,500)) && list(p.sources,12) && p.sources.length>0 && p.sources.every(s=>object(s,['id','text']) && text(s.id,80) && text(s.text,4000)) && unique(p.sources.map(s=>s.id)) && p.sources.reduce((n,s)=>n+s.text.length,0)<=8000)
  }
  return event
}
function output(content,{mode,payload:p}) {
  const ok = condition=>guard(condition,'FORMAT'); ok(typeof content==='string' && content.length<=24000)
  let o; try {o=JSON.parse(content)} catch (_) {fail('FORMAT')}
  if(mode==='ocr') ok(object(o,['text']) && text(o.text,4000,true))
  else if(mode==='classify') ok(object(o,['category','title','summary','priority','steps']) && categories.includes(o.category) && text(o.title,100) && text(o.summary,600) && ['high','medium','low'].includes(o.priority) && list(o.steps,8) && o.steps.every(s=>text(s,200)))
  else if(mode==='habit') habit.validateOutput(o,p)
  else {
    const extended = mode==='plan' && !!p.planning
    ok(object(o,extended?['items','feasibility','advice']:['items']) && list(o.items,mode==='plan'?32:12))
    if (extended) {
      const insufficient=p.planning.requiredMinutes>p.planning.availableMinutes
      ok(o.feasibility===(insufficient?'insufficient':'not_proven') && text(o.advice,500))
    }
    if(mode==='plan') {
      const ids=new Set(p.blocks.map(b=>b.id)); ok(o.items.every(i=>object(i,['blockId','action','reason']) && ids.has(i.blockId) && text(i.action,200) && text(i.reason,300)) && unique(o.items.map(i=>i.blockId)))
    } else {
      const sources=new Map(p.sources.map(s=>[s.id,s.text]))
      for(const i of o.items) {
        ok(object(i,mode==='review'?['sourceId','quote','answer']:['sourceId','quote','title','reason']) && sources.has(i.sourceId) && text(i.quote,500) && sources.get(i.sourceId).includes(i.quote))
        ok(mode==='review'?text(i.answer,800):text(i.title,100) && text(i.reason,300))
      }
    }
  }
  return o
}
module.exports={input,output}
