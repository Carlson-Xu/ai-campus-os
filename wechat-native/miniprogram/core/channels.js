'use strict'
const notices = require('./notices')
// Closed, compiled-in registry. No dynamic URL, account, provider, or executable adapter from storage.
const catalog = Object.freeze([
  {id:'local-demo', name:'本地演示源', status:'仅本机 · 合成样例', detail:'打开本页即接收一条固定样例；重复打开不会再次入箱。'},
  {id:'chaoxing', name:'学习通', status:'未授权 · 未接入', detail:'仅接受将来的机构官方授权事件。目前不会登录或读取学习通。'},
  {id:'wx-group', name:'微信群', status:'未授权 · 未接入', detail:'不会读取群聊、监听新消息或请求聊天权限。可自行粘贴并标注微信来源。'},
  {id:'qq', name:'QQ', status:'未授权 · 未接入', detail:'不会连接 QQ。可自行粘贴通知并标注 QQ 来源。'}
])
const adapters = Object.freeze({'local-demo': () => [{eventId:'sample-db-report-v1',text:'【本地演示】数据库实验报告周五晚上八点前交，下周二带纸质版。'}]})
function receive(state,id,channelId) {
  if (!Object.prototype.hasOwnProperty.call(adapters,channelId)) throw Error('来源未授权或未接入')
  let added=0,repeated=0;const noticeIds=[]
  for (const e of adapters[channelId]()) {
    const r=notices.ingest(state,e.text,id,{channelId,eventId:e.eventId});r.repeated?repeated++:added++;noticeIds.push(r.notice.id)
  }
  return {added,repeated,noticeIds}
}
function pullDemo(state,id){return receive(state,id,'local-demo')}
module.exports={catalog,receive,pullDemo}
