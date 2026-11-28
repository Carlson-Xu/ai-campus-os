'use strict'
// Deployment unit is one directory per cloud function. Keep the campusAgent copy byte-identical (tested).
const crypto = require('node:crypto')
const limits = Object.freeze({user:5, global:100, cooldown:15000, timeout:10000})
function fail(code, message) {const e = new Error(message || code); e.publicCode = code; throw e}
function provider(address,key,model,base) {
  let url
  try {url = new URL(address)} catch (_) {fail('CONFIG')}
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !key?.trim() || !model?.trim()) fail('CONFIG')
  if (base) url.pathname = url.pathname.replace(/\/+$/, '') + '/chat/completions'
  return {endpoint:url.href,key:key.trim(),model:model.trim()}
}
function settings(env,mode) {
  if (env.CAMPUS_AI_ENABLED !== '1' || !env.CAMPUS_AI_APPID) fail('CONFIG')
  // Select a whole tuple: never send an old key to a newly selected host.
  const modern = env.OPENAI_BASE_URL || env.OPENAI_API_KEY || env.OPENAI_MODEL
  const main = modern ? provider(env.OPENAI_BASE_URL,env.OPENAI_API_KEY,env.OPENAI_MODEL,true) : provider(env.CAMPUS_AI_ENDPOINT,env.CAMPUS_AI_KEY,env.CAMPUS_AI_MODEL,false)
  if (mode !== 'ocr') return main
  if (env.CAMPUS_VISION_BASE_URL || env.CAMPUS_VISION_API_KEY) return provider(env.CAMPUS_VISION_BASE_URL,env.CAMPUS_VISION_API_KEY,env.CAMPUS_VISION_MODEL,true)
  return env.CAMPUS_VISION_MODEL ? {...main,model:env.CAMPUS_VISION_MODEL.trim() || fail('CONFIG')} : main
}
function principal(ctx, env) {
  if (typeof ctx?.OPENID !== 'string' || !ctx.OPENID.trim() || ctx.OPENID.length > 256 || ctx.APPID !== env.CAMPUS_AI_APPID || !ctx.APPID) fail('AUTH')
  return crypto.createHash('sha256').update(ctx.APPID + ':' + ctx.OPENID).digest('hex')
}
function nextQuota(record,user,now) {
  const day = new Date(now).toISOString().slice(0,10)
  if (!record || typeof record.day !== 'string' || !Number.isSafeInteger(record.total) || record.total < 0 || !record.users || typeof record.users !== 'object' || Array.isArray(record.users)) fail('UNAVAILABLE')
  const entries = Object.values(record.users)
  if (entries.length > limits.global || entries.some(row => !Number.isSafeInteger(row?.count) || row.count < 1 || row.count > limits.user || !Number.isSafeInteger(row.last) || row.last < 0)) fail('UNAVAILABLE')
  const same = record.day === day, total = same ? record.total : 0, users = same ? {...record.users} : {}, prev = users[user]
  if (total >= limits.global || (prev && (prev.count >= limits.user || now - prev.last < limits.cooldown))) fail('LIMIT','今日额度已用尽或操作太快。')
  if (same && entries.reduce((sum,row)=>sum + row.count,0) !== record.total) fail('UNAVAILABLE')
  users[user] = {count:(prev?.count || 0)+1,last:now}
  return {day,total:total+1,users}
}
function reservation(db) {
  return user => db.runTransaction(async tx => {
    const ref = tx.collection('campus_ai_quota').doc('daily'), snap = await ref.get()
    await ref.set({data:nextQuota(snap.data,user,Date.now())})
  })
}
async function completion(cfg,messages,maxTokens,maxBytes) {
  const ctl = new AbortController(), timer = setTimeout(()=>ctl.abort(),limits.timeout)
  try {
    const response = await fetch(cfg.endpoint,{method:'POST',redirect:'error',signal:ctl.signal,headers:{Authorization:'Bearer '+cfg.key,'Content-Type':'application/json'},body:JSON.stringify({model:cfg.model,messages,max_tokens:maxTokens,temperature:0,stream:false})})
    if (!response.ok || !response.body) fail('UNAVAILABLE')
    if (Number(response.headers.get('content-length')) > maxBytes) fail('FORMAT')
    let size = 0; const chunks = []
    for await (const chunk of response.body) {size += chunk.length; if(size > maxBytes) fail('FORMAT'); chunks.push(Buffer.from(chunk))}
    let result; try {result = JSON.parse(Buffer.concat(chunks).toString('utf8'))} catch (_) {fail('FORMAT')}
    const choice = result?.choices?.[0]
    if (choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string' || choice.message.tool_calls || choice.message.function_call || choice.message.refusal) fail('FORMAT')
    return choice.message.content
  } finally {clearTimeout(timer); ctl.abort()}
}
module.exports = {limits,settings,principal,nextQuota,reservation,completion,fail}
