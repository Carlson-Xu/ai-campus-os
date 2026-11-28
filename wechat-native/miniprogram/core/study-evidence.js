// The provider receives only opaque excerpt ids and verbatim text, never a path or page.
const review = require('./review')
function scope(state,fileId,question='') {
  const f=review.source(state,fileId)
  if (!f) throw Error('资料已删除或编号重复。')
  const ordered=review.search(state,fileId,question).concat(review.entries(state,fileId))
  const rows=[], seen=new Set(); let size=0
  for(const r of ordered){
    if(!r.id || r.id.length>80 || !r.text.trim() || !r.page.trim() || seen.has(r.id)) continue
    seen.add(r.id)
    if(r.text.length>4000 || size+r.text.length>8000) continue
    rows.push({id:r.id,page:r.page,text:r.text});size+=r.text.length
    if(rows.length===12)break
  }
  if(!rows.length) throw Error('请先保存至少一条有位置的原文摘录。')
  return {fileId,sourceKey:review.signature(f),rows}
}
function sources(snapshot){return snapshot.rows.map(({id,text})=>({id,text}))}
function resolve(state,snapshot,item){
  if(!item || typeof item.sourceId!=='string')throw Error('缺少可核对的引用编号，无法确定。')
  const f=review.source(state,snapshot.fileId), sent=snapshot.rows.find(r=>r.id===item.sourceId)
  const live=f && review.entries(state,f.id).filter(r=>r.id===item.sourceId)
  if(!f || snapshot.sourceKey!==review.signature(f) || !sent || live.length!==1 || live[0].text!==sent.text || live[0].page!==sent.page || typeof item.quote!=='string' || !item.quote.trim() || !sent.text.includes(item.quote) || (item.page!==undefined && item.page!==sent.page)) throw Error('引用编号、位置或原文不符，无法确定；请重新提取。')
  return {fileId:f.id,sourceKey:snapshot.sourceKey,excerptId:sent.id,name:f.name,page:sent.page,quote:item.quote}
}
function answers(state,snapshot,result){
  if(!result || !Array.isArray(result.items)) throw Error('回答格式不正确，无法确定。')
  return result.items.map(item=>{
    const ref=resolve(state,snapshot,item)
    if(typeof item.answer!=='string' || !item.answer.trim())throw Error('回答为空，无法确定。')
    // Do not let model-written page references masquerade as locally verified positions.
    if(/第\s*[零一二三四五六七八九十百千\d]+\s*页|\b(?:p\.|page\s+)\s*\d/i.test(item.answer))throw Error('回答包含模型自行给出的页码，无法确定；请以原摘录位置为准。')
    return {...ref,answer:item.answer}
  })
}
module.exports={scope,sources,resolve,answers}
