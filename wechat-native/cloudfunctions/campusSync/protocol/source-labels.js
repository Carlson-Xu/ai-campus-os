'use strict'

// Self-reported provenance only; these labels never select an adapter.
const names = Object.freeze({chaoxing:'学习通', wechat:'微信', qq:'QQ', other:'其他'})
const options = Object.freeze([{id:'',name:'未标注'}, ...Object.keys(names).map(id=>({id,name:names[id]}))].map(option=>Object.freeze(option)))
const validSourceLabel = value => typeof value==='string' && Object.prototype.hasOwnProperty.call(names,value)
function sourceName(record) {
  if (record.channelId==='local-demo') return '本地演示源（非真实群消息）'
  return validSourceLabel(record.sourceLabel) ? names[record.sourceLabel] : ''
}
module.exports = {options, validSourceLabel, sourceName}
