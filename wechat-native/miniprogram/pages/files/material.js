// File bytes never enter the synchronous store; paths are device-local capabilities.
const {validSourceLabel} = require('../../core/source-labels')
const MB = 1024 * 1024
const MAX_FILE = 15 * MB, MAX_TOTAL = 60 * MB
function location(root, id, name) {
  if (!/^[\w-]{1,100}$/.test(id)) throw Error('资料编号无效')
  const ext = /\.([a-z0-9]{1,10})$/i.exec(name)
  return `${root}/materials/${id}${ext ? '.' + ext[1].toLowerCase() : ''}`
}
function used(files) { return files.reduce((n, f) => n + (Number.isSafeInteger(f.size) && f.size > 0 ? f.size : 0), 0) }
function capacity(files, size) {
  if (!Number.isSafeInteger(size) || size < 0) throw Error('无法确认文件大小')
  if (size > MAX_FILE) throw Error('单份资料不可超过 15 MiB')
  if (used(files) + size > MAX_TOTAL) throw Error('资料已达到 60 MiB 上限，请先删除不再需要的资料')
}
function link(state, courseId, taskId) {
  const task = taskId && state.tasks.find(t => t.id === taskId)
  if (taskId && !task) throw Error('任务已不存在，请重新选择')
  if (task && task.courseId && courseId && task.courseId !== courseId) throw Error('课程与任务不匹配')
  courseId = courseId || (task && task.courseId) || ''
  if (courseId && !state.courses.some(c => c.id === courseId)) throw Error('课程已不存在，请重新选择')
  return {courseId, taskId:taskId || ''}
}
function save({fs,root,store}, file, courseId, taskId, sourceLabel='wechat') {
  if (!validSourceLabel(sourceLabel)) throw Error('来源标签无效')
  const name = String(file.name || '未命名资料').trim().slice(0,200) || '未命名资料'
  const id = store.id(), path = location(root,id,name)
  const size = fs.statSync(file.path).size
  capacity(store.read().files,size)
  try { fs.mkdirSync(`${root}/materials`, true) } catch (e) { if (!/exist/i.test(e.errMsg || e.message)) throw e }
  try { fs.accessSync(path); throw Error('文件编号冲突，请重试') } catch (e) { if (!missing(e)) throw e }
  fs.copyFileSync(file.path,path)
  try {
    store.update(s => {
      capacity(s.files,size)
      if (s.files.some(f => f.id === id)) throw Error('资料编号冲突')
      s.files.unshift({id,name,path,size,sourceLabel,createdAt:new Date().toISOString(),...link(s,courseId,taskId)})
    })
  } catch (e) { try { fs.unlinkSync(path) } catch (_) { throw Error('索引写入失败且无法回收文件；请检查设备空间') } throw e }
  return id
}
function missing(e) { return /no such file|not exist|enoent/i.test(e.errMsg || e.message || '') }
function owned(root,f) { try { return f.path === location(root,f.id,f.name) } catch (_) { return false } }
function remove({fs,root,store}, id) {
  const f = store.read().files.find(f => f.id === id)
  if (!f) return
  // Never follow paths imported from a backup outside our private directory.
  const staged = owned(root,f) ? f.path+'.deleting' : ''
  let moved = false
  if (staged) try { fs.renameSync(f.path,staged); moved=true } catch(e) { if (!missing(e)) throw e }
  try {
    store.update(s => { s.files = s.files.filter(f => f.id !== id); if (Array.isArray(s.excerpts)) s.excerpts = s.excerpts.filter(e => e.fileId !== id) })
  } catch(e) { if(moved) fs.renameSync(staged,f.path); throw e }
  if(staged) try { fs.unlinkSync(staged) } catch(e) { if (!missing(e)) throw Error('记录已删除，但文件清理失败；请检查本机空间。') }
}
function search(files,q) { const needle = q.trim().toLowerCase(); return files.filter(f => f.name.toLowerCase().includes(needle)) }
function openMaterial(file,api,onFail) {
  const fail=()=>onFail('微信无法预览该文件，请检查格式或从原会话重新导入。')
  try {
    if(file && file.detached) return onFail('此资料仅保留摘录，原件未迁移，请重新导入。')
    if(!file || !owned(api.env.USER_DATA_PATH,file)) return onFail('无法验证本机文件，请重新导入。')
    api.getFileSystemManager().accessSync(file.path)
    const ext=file.path.split('.').pop().toLowerCase()
    if(/^(png|jpg|jpeg|webp|gif|bmp)$/.test(ext)) api.previewImage({urls:[file.path],fail})
    else if(/^(pdf|doc|docx|ppt|pptx|xls|xlsx)$/.test(ext)) api.openDocument({filePath:file.path,fileType:ext,showMenu:false,fail})
    else onFail('此格式可保存，但微信不支持在此预览。')
  } catch(e) { if(missing(e)) onFail('本机找不到原文件，请从微信会话重新导入。');else fail() }
}
module.exports = {location,capacity,used,link,save,remove,owned,search,openMaterial}
