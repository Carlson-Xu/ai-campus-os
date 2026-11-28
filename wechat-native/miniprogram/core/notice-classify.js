'use strict'
const store=require('./store'), {categoryNames}=require('./notices')
// Caller must obtain per-notice consent before invoking. Never send course lists or source identifiers.
async function classifySaved(noticeId, consentedText) {
  const gateway=require('./agent-api'), before=store.read().notices.find(n=>n.id===noticeId)
  if (!before || before.text!==consentedText || before.classifiedBy==='manual') return false
  if (!gateway.isEnabled()) throw Error('模型网关未启用')
  const result=await gateway.callAgent('classify',{purpose:'archive',text:before.text})
  if (!result || !Object.prototype.hasOwnProperty.call(categoryNames,result.category)) throw Error('云端分类无效')
  let applied=false
  store.update(s=>{const n=s.notices.find(x=>x.id===noticeId);if(n && n.text===before.text && n.classifiedBy===before.classifiedBy){n.category=result.category;n.classifiedBy='ai';applied=true}})
  return applied
}
module.exports={classifySaved}
