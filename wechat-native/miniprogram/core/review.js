// Local retrieval only: citations are resolved against the current material index.
const {owned} = require('../pages/files/material')
const TEXT_LIMIT = 4000, TXT_BYTES = 16 * 1024
function signature(f) { return JSON.stringify([f.id, f.path || '', f.createdAt || '']) }
function source(state, id) {
  const hits = state.files.filter(f => f.id === id)
  return hits.length === 1 ? hits[0] : null
}
function add(state, fileId, expected, page, text, id) {
  const f = source(state, fileId)
  if (!f || expected !== signature(f)) throw Error('来源资料已变更，请重新选择并核对摘录。')
  text = String(text || '').trim(); page = String(page || '').trim()
  if (!text || text.length > TEXT_LIMIT) throw Error('请填写 1 至 4000 字原文摘录。')
  if (!page || page.length > 40) throw Error('请填写页码或位置（无页码时可写章节、行号）。')
  const excerpts = state.excerpts || (state.excerpts = [])
  if (excerpts.some(e => e.id === id)) throw Error('摘录编号重复，请重试。')
  if (excerpts.length >= 300 || excerpts.reduce((n,e) => n + String(e.text || '').length, 0) + text.length > 120000) throw Error('摘录空间已满，请先删除不需要的摘录。')
  excerpts.unshift({id, fileId, sourceKey:expected, page, text})
}
function entries(state, fileId) {
  const f = source(state, fileId)
  if (!f) return []
  return (state.excerpts || []).filter(e => e.fileId === f.id && e.sourceKey === signature(f) && typeof e.text === 'string' && typeof e.page === 'string').map(e => ({id:e.id, name:f.name, page:e.page, text:e.text}))
}
function keywords(question) {
  const q = String(question || '').slice(0,160).toLowerCase().replace(/请问|请解释|什么是|是什么|有哪些|为什么|如何|怎么|哪些|[的吗呢？?，,、；;：:。！!（）()]/g,' ')
  return Array.from(new Set(q.trim().split(/\s+/).filter(Boolean))).slice(0,12)
}
function search(state, fileId, question) {
  const words = keywords(question)
  return entries(state,fileId).map(e => ({...e, matched:words.filter(k => e.text.toLowerCase().includes(k))})).filter(e => e.matched.length).sort((a,b) => b.matched.length - a.matched.length)
}
function outline(state, fileId, question) {
  const hits = String(question || '').trim() ? search(state,fileId,question) : entries(state,fileId)
  return hits.slice(0,10).map((e,i) => ({...e, heading:`${i+1}. ${e.matched && e.matched.length ? e.matched.join('、') : '回顾原文'}`}))
}
function readTxt(fs, root, f) {
  if (!f || !/\.txt$/i.test(f.name) || !owned(root,f)) throw Error('仅可读取已保存到本机资料库的 TXT。其他格式请手动摘录。')
  const size = fs.statSync(f.path).size
  if (!Number.isSafeInteger(size) || size < 1 || size > TXT_BYTES) throw Error('仅支持非空且不超过 16 KiB 的 UTF-8 TXT，请手动摘录。')
  const bytes = new Uint8Array(fs.readFileSync(f.path))
  if (bytes.length !== size) throw Error('资料已变化，请重新选择。')
  // Strict UTF-8 via ECMAScript's URI decoder, without relying on TextDecoder in WeChat.
  let escaped = ''
  for (let i=0;i<bytes.length;i++) escaped += '%' + ('0'+bytes[i].toString(16)).slice(-2)
  let text
  try { text = decodeURIComponent(escaped).replace(/^\uFEFF/,'') } catch (_) { throw Error('文件不是有效 UTF-8，请转换编码或手动摘录。') }
  if (!text.trim() || /[\x00-\x08\x0b\x0e-\x1f\x7f]/.test(text)) throw Error('未发现可用纯文本，请手动摘录。')
  return text
}
module.exports = {signature,source,add,entries,keywords,search,outline,readTxt,TXT_BYTES,TEXT_LIMIT}
