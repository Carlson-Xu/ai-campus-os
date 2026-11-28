'use strict'
const store = require('../../core/store')
const snapshot = require('./snapshot')
const errors = {AUTH:'无法确认当前微信账户。',CONFLICT:'云端版本已改变。请先刷新状态，核对后重新操作。',EMPTY:'当前账户没有可用快照。',SIZE:'快照超过 128 KiB。',SNAPSHOT:'云端拒绝了不符合备份协议的内容。',ARGUMENT:'请求版本不兼容，请更新小程序。',UNAVAILABLE:'云同步暂不可用，请检查网络、云函数及数据库配置。本机功能仍可用。'}
function confirm(title,content,button) {return new Promise((resolve,reject) => wx.showModal({title,content,confirmText:button,success:r => resolve(r.confirm),fail:reject}))}
Page({
  data:{ready:false,known:false,exists:false,version:0,busy:false,message:''},
  onShow(){this.active=true; const g=getApp().globalData; this.setData({ready:!!((g.cloudReady === undefined ? g.aiEnabled : g.cloudReady) && wx.cloud && wx.cloud.callFunction),known:false,message:''})},
  onHide(){this.active=false}, onUnload(){this.active=false},
  async request(data){
    let r; try {r=(await wx.cloud.callFunction({name:'campusSync',data})).result} catch (_) {throw Error(errors.UNAVAILABLE)}
    if (!r || !r.ok) throw Error(errors[r && r.code] || errors.UNAVAILABLE)
    if (!Number.isSafeInteger(r.version) || r.version<0 || typeof r.exists!=='boolean') throw Error(errors.UNAVAILABLE)
    return r
  },
  async run(fn){if (!this.active || !this.data.ready || this.data.busy) return; this.setData({busy:true,message:''}); try {await fn()} catch (e) {this.setData({known:false,message:e.message || errors.UNAVAILABLE})} finally {this.setData({busy:false})}},
  meta(r,message){if(this.active)this.setData({known:true,exists:r.exists,version:r.version,message})},
  refresh(){return this.run(async()=>this.meta(await this.request({action:'status'}),'已检查云端状态。'))},
  upload(){return this.run(async()=>{
    if(!this.data.known)return; const version=this.data.version, text=snapshot.encode(store.read())
    if(!await confirm('上传本机快照？',(this.data.exists ? `将替换云端第 ${version} 版，不会合并。` : '将学习记录保存到当前微信账户。') + '包含通知正文及已保存的截图识别文字，不含截图、摘录和摘录复习提醒。','上传快照') || !this.active)return
    this.meta(await this.request({action:'upload',version,snapshot:text}),'已上传快照。')
  })},
  restore(){return this.run(async()=>{
    if(!this.data.known || !this.data.exists)return; const version=this.data.version, before=store.raw()
    const r=await this.request({action:'download',version}); if(!this.active)return
    const next=snapshot.restore(r.snapshot,store.read())
    if(!await confirm('替换本机学习记录？',`云端第 ${version} 版含 ${next.courses.length} 门课程、${next.tasks.length} 个任务。将替换设置、课表、任务、通知和计划；保留本机资料、摘录和摘录复习提醒，但解除资料关联。`, '确认还原') || !this.active)return
    if(store.raw()!==before)throw Error('本机记录已改变，已取消还原。请重新核对。')
    store.replace(next); this.meta(r,'已还原到本机。')
  })},
  remove(){return this.run(async()=>{
    if(!this.data.known || !this.data.exists)return; const version=this.data.version
    if(!await confirm('删除云端快照？',`将永久删除当前账户的第 ${version} 版快照。本机记录不会改变。`,'确认删除') || !this.active)return
    this.meta(await this.request({action:'delete',version}),'云端快照已删除，本机数据未变。')
  })}
})
