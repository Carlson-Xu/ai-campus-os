'use strict'
const backup = require('../../core/backup')
const store = require('../../core/store')
const {MAX_BYTES,checkCloudPacket} = require('./policy')
function encode(state) {
  const notices = state.notices.map(n => {const copy = {...n}; delete copy.sources; return copy})
  const projection = {...state,files:[],excerpts:[],reminders:[],notices}
  delete projection.learningProfileMarkdown
  const text = backup.encode(projection)
  // In the mini-program there's no Buffer. Count bytes of the exact JSON sent over the wire.
  if (text.length > MAX_BYTES || encodeURIComponent(text).replace(/%[0-9A-F]{2}/g,'x').length > MAX_BYTES) throw Error('快照超过 128 KiB，请改用本地备份。')
  checkCloudPacket(backup.decode(text)); return text
}
function restore(text,local) {
  checkCloudPacket(backup.decode(text))
  const next = backup.restore(text,local)
  next.files = local.files.map(f => ({...f,courseId:'',taskId:''})); next.excerpts = local.excerpts; next.reminders = store.migrate(local).reminders
  return store.validate(next)
}
module.exports = {encode,restore}
