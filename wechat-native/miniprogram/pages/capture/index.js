'use strict'
const store = require('../../core/store')
const notices = require('../../core/notices')
const gateway = require('../../core/agent-api')
const MB = 1024 * 1024
const supported = ['jpg', 'jpeg', 'png', 'webp']
function message(e) { return String(e && (e.errMsg || e.message) || '') }
function cancelled(e) { return /cancel/i.test(message(e)) }
function api(name, args) {
  return new Promise((resolve, reject) => wx[name]({ ...args, success: resolve, fail: reject }))
}
function persist(picture, text, fromOCR) {
  const fs = wx.getFileSystemManager(), dir = `${wx.env.USER_DATA_PATH}/captures`
  if (!supported.includes(picture.ext)) throw Error('请选择 JPG、PNG 或 WebP 图片')
  const size = fs.statSync(picture.path).size
  if (!Number.isSafeInteger(size) || size <= 0 || size > 8 * MB) throw Error('截图为空或超过 8 MiB，请裁剪后重试')
  const id = store.id(), path = `${dir}/${id}.${picture.ext}`
  const source = { kind: 'screenshot', id, name: `${fromOCR ? '云视觉转录' : '人工录入'}·通知截图.${picture.ext}`, path, size }
  try { fs.mkdirSync(dir, true) } catch (e) { if (!/exist/i.test(message(e))) throw e }
  const entries = fs.readdirSync(dir)
  if (entries.includes(`${id}.${picture.ext}`)) throw Error('截图编号冲突，请重试')
  if (entries.reduce((n, f) => n + fs.statSync(`${dir}/${f}`).size, size) > 24 * MB) throw Error('本机来源截图已达到 24 MiB 容量限制')
  let result
  try {
    fs.copyFileSync(picture.path, path)
    store.update(s => {
      // ingest runs the shared offline archive pipeline in this transaction.
      result = notices.ingest(s, text, store.id)
      const notice = result.notice
      if (!notice.sources) notice.sources = []
      notice.sources.push(source)
    })
  } catch (e) {
    try { fs.unlinkSync(path) } catch (cleanupError) {
      if (!/no such file|not exist|enoent/i.test(message(cleanupError))) throw Error('导入失败，且无法清理截图副本。请检查本机空间。')
    }
    throw e
  }
  return { notice: result.notice, repeated: result.repeated, path }
}
const page = {
  data: { picture: null, text: '', busy: false, recognizing: false, prompting: false, consent: false, available: false, feedback: '', savedId: '', demo: false },
  onShow() { this.setData({ available: gateway.isEnabled() }) },
  onUnload() { this.closed = true; this.invalidate() },
  invalidate() { this.generation = (this.generation || 0) + 1; return this.generation },
  current(token) { return !this.closed && this.generation === token },
  async toggleVision() {
    if (this.data.prompting || this.data.busy || this.data.savedId) return
    if (this.data.consent) {
      this.invalidate(); this.setData({ consent: false, recognizing: false, feedback: '已关闭自动识别；已发送的请求不可撤回，迟到结果不会写入。' }); return
    }
    if (!gateway.isEnabled()) return
    this.setData({ prompting: true })
    try {
      const r = await api('showModal', { title: '开启本页云视觉？', content: '本页随后选择的截图将发送给 campusAgent 及其视觉模型服务。识别原文和原图会保存到本机并进入待复核，不会自动创建任务。请勿选择敏感图片。离开本页即失效。', confirmText: '同意开启' })
      if (!this.closed && r.confirm) this.setData({ consent: true, demo: false, feedback: '已开启。选择截图即可识别；已有图片可点“识别当前图片”。' })
    } catch (_) { if (!this.closed) this.setData({ feedback: '未能获取授权，图片不会发送。' }) }
    finally { if (!this.closed) this.setData({ prompting: false }) }
  },
  async choose() {
    if (this.data.busy || this.data.prompting || this.data.savedId) return
    const token = this.invalidate()
    this.setData({ busy: true, recognizing: false, feedback: '' })
    try {
      if (typeof wx.chooseMedia !== 'function') throw Error('当前微信不支持选图，请升级后再试')
      const r = await api('chooseMedia', { count: 1, mediaType: ['image'], sourceType: ['album', 'camera'], sizeType: ['original'] })
      const f = r.tempFiles && r.tempFiles[0]
      if (!f || !f.tempFilePath) throw Error('未取得图片，请重新选择')
      if (f.size > 8 * MB) throw Error('图片超过 8 MiB，请裁剪后重试')
      const info = await api('getImageInfo', { src: f.tempFilePath })
      const ext = String(info.type || '').toLowerCase()
      if (!supported.includes(ext)) throw Error('请选择 JPG、PNG 或 WebP 图片')
      if (!this.current(token)) return
      this.fromOCR = false
      this.setData({ picture: { path: f.tempFilePath, ext, width: Number(info.width) || 0, height: Number(info.height) || 0 }, text: '', busy: false, demo: false, feedback: '' })
      if (this.data.consent) return this.recognize()
    } catch (e) {
      if (this.current(token)) this.setData({ feedback: cancelled(e) ? '已取消，当前内容未变更。' : `选图失败，已保留当前内容。${message(e)}` })
    } finally { if (this.current(token)) this.setData({ busy: false }) }
  },
  async recognize() {
    if (!this.data.consent || this.data.busy || this.data.savedId || this.data.recognizing || !this.data.picture) return
    const token = this.invalidate(), pic = this.data.picture
    this.setData({ recognizing: true, feedback: '正在提取截图原文…可更换图片或切换人工录入。' })
    try {
      if (!gateway.isEnabled()) throw Error('云视觉未配置')
      const fs = wx.getFileSystemManager(), size = fs.statSync(pic.path).size
      if (!Number.isSafeInteger(size) || size <= 0 || size > MB || pic.ext === 'webp') throw Error('云视觉仅支持不超过 1 MiB 的 JPG / PNG，请裁剪或转存后换图')
      if (pic.width > 8192 || pic.height > 8192 || pic.width * pic.height > 16000000) throw Error('云视觉图片分辨率过高，请裁剪后重试')
      const payload = { mimeType: pic.ext === 'png' ? 'image/png' : 'image/jpeg', base64: fs.readFileSync(pic.path, 'base64') }
      const result = await gateway.callAgent('ocr', payload)
      if (!this.current(token)) return
      if (!result || typeof result.text !== 'string' || !result.text.trim() || result.text.length > 4000) throw Error('未取得有效原文')
      this.fromOCR = true
      this.setData({ text: result.text, recognizing: false })
      if (this.save()) this.openInbox()
    } catch (e) {
      if (this.current(token)) this.setData({ feedback: `识别未完成，未自动保存。${message(e)}。可重试或对照图片人工录入。` })
    } finally { if (this.current(token)) this.setData({ recognizing: false }) }
  },
  manual() { this.invalidate(); this.setData({ recognizing: false, consent: false, feedback: '已切换人工录入。未完成的识别不会写入。' }) },
  showDemo() { this.setData({ demo: !this.data.demo }) },
  preview() {
    const pic = this.data.picture
    if (pic) wx.previewImage({ current: pic.path, urls: [pic.path], fail: () => this.setData({ feedback: '图片预览失败，请重新选择；已输入的原文未变更。' }) })
  },
  input(e) { if (!this.data.busy && !this.data.savedId && !this.data.recognizing) { this.fromOCR = false; this.setData({ text: e.detail.value }) } },
  save() {
    if (this.data.busy || this.data.savedId || this.data.recognizing) return false
    const { picture, text } = this.data
    if (!picture || !text.trim()) { this.setData({ feedback: '请先选择来源图片，并对照输入通知原文。' }); return false }
    this.setData({ busy: true, feedback: '' })
    try {
      const r = persist(picture, text, this.fromOCR)
      this.setData({ picture: { path: r.path, ext: picture.ext }, savedId: r.notice.id, feedback: r.repeated ? '原文已在收件箱。已追加本次来源截图，未重复创建候选。' : '截图和原文已保存到收件箱。候选需经你复核，尚未创建任务。' }); return true
    } catch (e) { this.setData({ feedback: `未保存，原文仍在本页。${message(e)}` }); return false }
    finally { this.setData({ busy: false }) }
  },
  openInbox() {
    const id = this.data.savedId, url = '/pages/inbox/index', pages = getCurrentPages(), previous = pages[pages.length - 2]
    const fail = () => { if (!this.closed) this.setData({ feedback: '通知已保存。无法打开收件箱，请从首页进入。' }) }
    if (previous && previous.route === url.slice(1)) { previous.setData({ activeId: id }); wx.navigateBack({ delta: 1, fail }) }
    else wx.redirectTo({ url: `${url}?noticeId=${encodeURIComponent(id)}`, fail })
  },
  restart() { if (this.data.savedId) { this.invalidate(); this.fromOCR = false; this.setData({ picture: null, text: '', savedId: '', feedback: '' }) } }
}
Page(page)
