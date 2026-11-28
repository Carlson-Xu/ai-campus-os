const store = require('../../core/store')
const material = require('../files/material')

const blank = () => ({course:null, tasks:[], files:[], notices:[], changes:[], error:''})
const weekdays = ['周一','周二','周三','周四','周五','周六','周日']
const frequency = {all:'每周', odd:'单周', even:'双周'}
function linked(row, courseId, taskIds) {
  return row.courseId === courseId || taskIds.has(row.taskId)
}
function dossier(s, id) {
  const c = s.courses.find(row => row.id === id)
  if (!c) return {...blank(), error:'找不到这门课程，可能已被删除。请返回课表重新选择。'}
  const tasks = s.tasks.filter(t => t.courseId === id)
  const taskIds = new Set(tasks.map(t => t.id))
  const sources = new Set(tasks.map(t => t.sourceId).filter(Boolean))
  return {
    course:{name:c.name, teacher:c.teacher || '', location:c.location || '', time:`${weekdays[c.weekday-1]} ${c.start}–${c.end}`, rule:`${frequency[c.parity] || '每周'} · 第 ${c.from || 1}–${c.to || s.settings.weeks} 周`},
    changes:s.courseExceptions.filter(x => x.courseId === id).map(x => ({id:x.id, date:x.fromDate, detail:x.toDate ? `调至 ${x.toDate} ${x.start || c.start}–${x.end || c.end}` : '停课'})),
    tasks:tasks.map(t => ({id:t.id,title:t.title,done:t.done,due:t.due ? t.due.replace('T',' ') : ''})),
    files:s.files.filter(f => linked(f,id,taskIds)).map(f => ({id:f.id,name:f.name,detached:!!f.detached})),
    notices:s.notices.filter(n => linked(n,id,taskIds) || sources.has(n.id) || n.candidates.some(v => v && linked(v,id,taskIds))).map(n => ({id:n.id,category:require('../../core/notices').categoryNames[n.category] || '原通知',demo:n.channelId==='local-demo',preview:n.text.slice(0,100) + (n.text.length > 100 ? '…' : '')})),
    error:''
  }
}
Page({
  data:blank(),
  onLoad(options){this.courseId = (options || {}).id || ''},
  onShow(){try{this.setData(dossier(store.read(), this.courseId))}catch(e){this.setData({...blank(),error:e.message})}},
  openFile(e){try{
    const s = store.read(), id = e.currentTarget.dataset.id
    const taskIds = new Set(s.tasks.filter(t => t.courseId === this.courseId).map(t => t.id))
    const f = s.files.find(row => row.id === id && linked(row,this.courseId,taskIds))
    if (!this.courseId || !s.courses.some(c => c.id === this.courseId) || !f) throw Error('资料已移除或不再关联本课。')
    this.setData({error:''}); material.openMaterial(f, wx, error => this.setData({error}))
  }catch(e){this.setData({error:e.message})}},
  openNotice(e){const id = e.currentTarget.dataset.id
    if(this.data.notices.some(n => n.id === id)) wx.navigateTo({url:'/pages/inbox/index?noticeId='+encodeURIComponent(id), fail:()=>this.setData({error:'未能打开通知收件箱，请返回后重试。'})})
  }
})
