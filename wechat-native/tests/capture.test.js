'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const store = require('../miniprogram/core/store')
let definition
global.Page = p => { definition = p }
require('../miniprogram/pages/capture/index')
delete global.Page
const config = require('../miniprogram/config')
function setup() {
  const root = 'wxfile://usr', tmp = 'wxfile://tmp_1', files = new Map([[tmp, 1234]])
  const values = new Map(), log = []
  const fs = {
    mkdirSync() {}, readdirSync: d => [...files.keys()].filter(k => k.startsWith(d + '/')).map(k => k.slice(d.length + 1)),
    statSync(p) { if (!files.has(p)) throw Error('no such file'); return {size: files.get(p)} },
    copyFileSync(a,b) { files.set(b, this.statSync(a).size) }, unlinkSync(p) { if (!files.delete(p)) throw Error('no such file') }
  }
  global.wx = { env: { USER_DATA_PATH: root }, getFileSystemManager: () => fs,
    chooseMedia(opts) { log.push(opts); opts.success({tempFiles: [{tempFilePath: tmp, size: 1234}]}) },
    getImageInfo(opts) { opts.success({type: 'png'}) }, previewImage(opts) { log.push(opts) },
    getStorageSync: k => values.get(k) || '', getStorageInfoSync: () => ({keys: [...values.keys()]}), setStorageSync: (k,v) => values.set(k,v)
  }
  const p = { ...definition, data: {...definition.data}, setData(v) { Object.assign(this.data,v) } }
  return {p,files,tmp,fs,log}
}
test('select or photograph, preview, transcribe and persist once without creating tasks', async () => {
  const {p, tmp, files, log} = setup(); await p.choose(); p.preview()
  assert.deepEqual(log[0].sourceType, ['album','camera']); assert.deepEqual(log[0].mediaType,['image']); assert.deepEqual(log[1].urls,[tmp]); assert.equal(p.data.text,'')
  const text = '  交作业\n2026-09-21 16:30 答辩  '
  p.input({detail:{value:text}}); p.save(); p.save(); files.delete(tmp)
  const state = store.read(), n = state.notices[0], source = n.sources[0]
  assert.equal(n.text,text); assert.equal(state.tasks.length,0); assert.equal(n.candidates.length,2); assert.equal(n.sources.length,1)
  assert.match(source.path,/^wxfile:\/\/usr\/captures\/[\w-]+\.png$/); assert.equal(files.get(source.path),source.size); assert.equal(p.data.savedId,n.id); assert.match(p.data.feedback,/尚未创建任务/)
})
test('repeated notice adds source without duplicating candidates', async () => {
  const {p} = setup()
  for(let i=0;i<2;i++) { if(i) p.restart(); await p.choose(); p.input({detail:{value:'签到'}}); p.save() }
  const state = store.read(); assert.equal(state.notices.length,1); assert.equal(state.notices[0].sources.length,2); assert.equal(state.notices[0].candidates.length,1); assert.match(p.data.feedback,/追加/)
})
test('failed/cancelled replacement keeps prior preview and exact text', async () => {
  const {p} = setup(); await p.choose(); p.input({detail:{value:'通知\n原文'}}); const old = p.data.picture
  wx.chooseMedia = o => o.fail({errMsg:'chooseMedia:fail cancel'}); await p.choose(); assert.match(p.data.feedback,/取消/)
  wx.chooseMedia = o => o.fail({errMsg:'permission denied'}); await p.choose(); assert.match(p.data.feedback,/选图失败/)
  assert.equal(p.data.picture,old); assert.equal(p.data.text,'通知\n原文'); assert.equal(p.data.busy,false)
})
test('store failure rolls back local copy and enables retry with same draft', async () => {
  const {p,files,tmp} = setup(); await p.choose(); p.input({detail:{value:'登记'}})
  const orig = wx.setStorageSync; wx.setStorageSync = () => { throw Error('quota') }; p.save()
  assert.deepEqual([...files.keys()],[tmp]); assert.equal(store.read().notices.length,0); assert.equal(p.data.text,'登记'); assert.equal(p.data.savedId,''); assert.match(p.data.feedback,/未保存/)
  wx.setStorageSync = orig; p.save(); assert.equal(store.read().notices.length,1)
})
test('blank input, missing image and copy failure do not write notices', async () => {
  const {p,fs,files,tmp} = setup(); p.input({detail:{value:'原文'}}); p.save(); assert.match(p.data.feedback,/先选择/)
  await p.choose(); p.input({detail:{value:'   '}}); p.save(); assert.equal(files.size,1)
  p.input({detail:{value:'完整原文'}}); fs.copyFileSync=(a,b) => {files.set(b,1);throw Error('disk full')}; p.save()
  assert.deepEqual([...files.keys()],[tmp]); assert.equal(store.read().notices.length,0); assert.equal(p.data.text,'完整原文'); assert.match(p.data.feedback,/未保存/)
})
function cloudSetup(t, handle) {
  const ctx = setup(), old = {...config}, calls = [], visits = []
  Object.assign(config, { enableAI:true, cloudEnv:'test' }); t.after(()=>Object.assign(config,old))
  wx.cloud = { callFunction: opts => { calls.push(opts); return handle(opts) } }
  ctx.fs.readFileSync = (path,encoding) => { assert.equal(encoding,'base64'); return Buffer.alloc(ctx.files.get(path)).toString('base64') }
  wx.showModal = opts => opts.success({confirm:true})
  global.getCurrentPages = () => []; wx.redirectTo = opts => visits.push(opts.url)
  ctx.p.onShow(); return {...ctx,calls,visits}
}
const tick = () => new Promise(resolve=>setImmediate(resolve))
test('configured is not consent: decline never sends or saves; demo is isolated', async t => {
  const {p,calls} = cloudSetup(t,()=>assert.fail('sent without consent'))
  wx.showModal = opts => opts.success({confirm:false}); await p.toggleVision(); await p.choose(); p.showDemo()
  assert.equal(calls.length,0); assert.equal(p.data.text,''); assert.equal(store.read().notices.length,0)
})
test('consented OCR calls campusAgent once and opens exact saved notice for review', async t => {
  const text=' 签到\n提交作业 ', {p,calls,visits,files} = cloudSetup(t,async()=>({result:{data:{text}}}))
  await p.toggleVision(); await p.choose(); await p.recognize(); p.save()
  const s=store.read(), n=s.notices[0]; assert.equal(calls.length,1); assert.equal(calls[0].name,'campusAgent'); assert.equal(calls[0].data.mode,'ocr'); assert.equal(calls[0].data.payload.mimeType,'image/png'); assert.ok(calls[0].data.payload.base64)
  assert.equal(n.text,text); assert.equal(n.classifiedBy,'rules'); assert.equal(n.category,'task'); assert.ok(n.candidates.every(c=>!c.taskId && !c.due)); assert.equal(n.sources.length,1); assert.ok(files.has(n.sources[0].path)); assert.match(n.sources[0].name,/云视觉/); assert.equal(s.tasks.length,0); assert.deepEqual(visits,['/pages/inbox/index?noticeId='+n.id])
})
test('replace during OCR discards stale result without double import', async t => {
  const queue=[], {p,files,tmp,calls}=cloudSetup(t,()=>new Promise(r=>queue.push(r)))
  await p.toggleVision(); const first=p.choose(); await tick(); assert.equal(queue.length,1)
  files.set(tmp+'2',400); wx.chooseMedia=o=>o.success({tempFiles:[{tempFilePath:tmp+'2',size:400}]})
  const next=p.choose(); await tick(); await p.recognize(); assert.equal(calls.length,2)
  queue[1]({result:{data:{text:'新图片'}}}); await next
  queue[0]({result:{data:{text:'旧图片'}}}); await first
  const s=store.read(); assert.deepEqual(s.notices.map(n=>n.text),['新图片']); assert.equal(s.notices[0].sources[0].size,400)
})
test('manual takeover or unload rejects in-flight result', async t => {
  const queue=[], {p}=cloudSetup(t,()=>new Promise(r=>queue.push(r)))
  await p.toggleVision(); const first=p.choose(); await tick(); p.manual(); p.input({detail:{value:'人工草稿'}})
  queue.shift()({result:{data:{text:'识别文字'}}}); await first; assert.equal(p.data.text,'人工草稿')
  await p.toggleVision(); const second=p.recognize(); await tick(); p.onUnload(); queue.shift()({result:{data:{text:'迟到'}}}); await second; assert.equal(store.read().notices.length,0)
})
test('oversize image, malformed OCR or cloud failure preserve editable source', async t => {
  let response={error:{code:'CONFIG'}}, {p,files,tmp,calls}=cloudSetup(t,async()=>({result:response}))
  await p.toggleVision(); files.set(tmp,1024*1024+1); await p.choose(); assert.equal(calls.length,0); assert.match(p.data.feedback,/1 MiB/)
  files.set(tmp,24); await p.recognize(); assert.match(p.data.feedback,/云端模型尚未配置/); response={data:{text:'  '}}; await p.recognize(); assert.equal(store.read().notices.length,0); assert.equal(p.data.text,'')
  p.input({detail:{value:'可见原文'}}); p.save(); assert.equal(store.read().notices[0].text,'可见原文')
})
test('storage failure after OCR can be retried without resending image', async t => {
  const {p,calls,files,tmp}=cloudSetup(t,async()=>({result:{data:{text:'报名'}}}))
  await p.toggleVision(); const setter=wx.setStorageSync; wx.setStorageSync=()=>{throw Error('quota')}; await p.choose()
  assert.equal(p.data.text,'报名'); assert.deepEqual([...files.keys()],[tmp]); assert.equal(store.read().notices.length,0); assert.match(p.data.feedback,/未保存/)
  wx.setStorageSync=setter; p.save(); assert.equal(calls.length,1); assert.equal(store.read().notices[0].sources.length,1)
})
