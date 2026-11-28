const api=require('./agent-api')
const evidence=require('./study-evidence')
function consent(content){return new Promise((ok,fail)=>wx.showModal({title:'发送摘录给模型？',content,confirmText:'同意发送',success:r=>ok(r.confirm===true),fail}))}
async function request(mode,snapshot,question,isCurrent){
  if(!api.isEnabled())throw Error('模型未配置。可选择本地检索、提纲或规则提取，不发送数据。')
  const n=snapshot.rows.length, size=snapshot.rows.reduce((s,r)=>s+r.text.length,0)
  if(!await consent(`将${mode==='review'?'问题及':''}本资料的 ${n} 条摘录（${size} 字）及其编号发给配置的云函数与模型服务商。不会发送附件、路径或其他资料。`) || !isCurrent())return null
  return api.callAgent(mode,{...(mode==='review'?{question}:{}),sources:evidence.sources(snapshot)})
}
module.exports={isEnabled:api.isEnabled,request}
