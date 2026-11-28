'use strict'
function checkCloudPacket(p) {
  if ('learningProfileMarkdown' in p) throw Error('云快照不能包含私人 Markdown 学习档案。')
  if ('reminders' in p || p.sources.length || p.excerpts.length || p.notices.some(n => 'sources' in n)) throw Error('快照不能含文件、摘录、复习提醒或截图。')
  function inspect(x) {
    if (typeof x === 'string' && /(?:wxfile:\/\/|file:\/\/|https?:\/\/(?:usr|tmp)\/|(?:^|[^a-z])[a-z]:[\\/]|\/(?:private\/var|var\/mobile|storage\/emulated|data\/user|Users|home)\/|data:[^\s,]{0,100};base64,)/i.test(x)) throw Error('学习记录含设备路径或内嵌数据，请移除后再上传。')
    if (x && typeof x === 'object') Object.keys(x).forEach(k => inspect(x[k]))
  }
  inspect(p)
}
module.exports = {checkCloudPacket,MAX_BYTES:128*1024}
