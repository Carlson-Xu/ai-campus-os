'use strict'
const {createHash} = require('node:crypto')
const {decode} = require('./protocol/backup')
const {MAX_BYTES,checkCloudPacket} = require('./protocol/policy')
const fail = code => ({ok:false, code})
function safePacket(text) {
  const p = decode(text); checkCloudPacket(p)
  // Store only validated fields; never persist the caller's raw JSON (e.g. duplicate keys).
  return JSON.stringify({format:'ai-campus-os/learning-records',version:1,...p})
}
const fields = {status:[],download:['version'],upload:['version','snapshot'],delete:['version']}
function makeService(repository, getContext) {
  return async function (e) {
    const {OPENID} = getContext() || {}
    if (typeof OPENID !== 'string' || !OPENID.trim()) return fail('AUTH')
    if (!e || typeof e.action !== 'string' || !Object.hasOwn(fields,e.action) || !Object.hasOwn(e,'action')) return fail('ARGUMENT')
    const keys = fields[e.action]
    if (Object.keys(e).length !== 1+keys.length || !keys.every(k => Object.hasOwn(e,k))) return fail('ARGUMENT')
    if (keys.includes('version') && (!Number.isSafeInteger(e.version) || e.version < 0 || e.version >= Number.MAX_SAFE_INTEGER)) return fail('ARGUMENT')
    let snapshot = ''
    if (e.action === 'upload') {
      if (typeof e.snapshot !== 'string') return fail('ARGUMENT')
      if (Buffer.byteLength(e.snapshot,'utf8') > MAX_BYTES) return fail('SIZE')
      try {snapshot = safePacket(e.snapshot)} catch (_) {return fail('SNAPSHOT')}
    }
    const id = createHash('sha256').update(OPENID).digest('hex').slice(0,32)
    try {
      if (e.action === 'status' || e.action === 'download') {
        const row = await repository.read(id,e.action === 'download')
        const meta = {ok:true,version:row ? row.version : 0,exists:!!(row && row.exists)}
        if (e.action === 'status') return meta
        if (e.version !== meta.version) return fail('CONFLICT')
        return meta.exists ? {...meta,snapshot:row.snapshot} : fail('EMPTY')
      }
      if (e.action === 'delete' && e.version === 0) return fail('EMPTY')
      const exists = e.action === 'upload', version = e.version+1
      const changed = await repository.cas(id,e.version,{version,exists,snapshot})
      return changed ? {ok:true,version,exists} : fail('CONFLICT')
    } catch (_) {return fail('UNAVAILABLE')}
  }
}
function databaseRepo(db) {
  const c = db.collection('campus_snapshots')
  return {
    async read(id,full) {
      const query = c.where({_id:id}); const r = await (full ? query : query.field({version:true,exists:true})).limit(1).get()
      return r.data[0]
    },
    async cas(id,version,data) {
      if (version === 0) {
        try {await c.add({data:{_id:id,...data}}); return true}
        catch (error) {if (await this.read(id,false)) return false; throw error}
      }
      // One atomic version-conditioned update; never read-then-set. Tombstones prevent ABA after delete.
      const where = {_id:id,version}; if (!data.exists) where.exists = true
      const r = await c.where(where).update({data}); return r.stats.updated === 1
    }
  }
}
module.exports = {makeService,databaseRepo,MAX_BYTES,safePacket}
