const store = require('../../core/store')
const summary = require('../../core/course-summary')
const review = require('../../core/review')
const gateway = require('../../core/agent-api')
const material = require('../files/material')
const {categoryNames} = require('../../core/notices')

const weekdays = ['周一','周二','周三','周四','周五','周六','周日']
const frequency = {all:'每周', odd:'单周', even:'双周'}
const types = [{id:'notice',label:'通知'},{id:'file',label:'资料'},{id:'summary',label:'AI 总结'}]
const blank = () => ({course:null,tasks:[],files:[],notices:[],changes:[],entries:[],sourceOptions:[summary.SOURCE_ALL],sourceIndex:0,sameName:false,error:''})
const results = () => ({answers:[],summaryNote:'',citation:null})
const target = e => e.currentTarget.dataset
const sendConsent = content => new Promise((resolve,reject) => wx.showModal({title:'同意本次云摘要？',content,confirmText:'同意发送',success:r=>resolve(r.confirm === true),fail:reject}))

Page({
  data:{...blank(),...results(),type:'notice',types,modes:summary.MODES.map(({id,label})=>({id,label})),modeIndex:0,busy:false,enabled:false,scheduleOpen:false},
  onLoad(options){this.courseId = (options || {}).id || ''},
  onShow(){this.refresh()},
  onHide(){this.serial = (this.serial || 0) + 1; this.setData({busy:false,citation:null})},
  onUnload(){this.serial = (this.serial || 0) + 1},
  refresh(filter){
    try{
      const s = store.read(), a = summary.archive(s,this.courseId), c = a.course
      if (filter === undefined) filter = (this.data.sourceOptions[this.data.sourceIndex] || {}).id
      const sourceIndex = Math.max(0,a.choices.findIndex(choice => choice.id === filter))
      filter = a.choices[sourceIndex].id
      if(this.snapshot){
        try {summary.verifySources(s,this.snapshot)} catch (_) {this.clearSummary()}
      }
      this.setData({
        course:{name:c.name, teacher:c.teacher || '', location:c.location || '', time:`${weekdays[c.weekday-1]} ${c.start}–${c.end}`, rule:`${frequency[c.parity] || '每周'} · 第 ${c.from || 1}–${c.to || s.settings.weeks} 周`},
        changes:s.courseExceptions.filter(x => x.courseId === c.id).map(x => ({id:x.id,date:x.fromDate,detail:x.toDate ? `调至 ${x.toDate} ${x.start || c.start}–${x.end || c.end}` : '停课'})),
        tasks:a.tasks.map(t => ({id:t.id,title:t.title,done:t.done,due:t.due ? t.due.replace('T',' ') : ''})),
        files:a.files.map(f => ({id:f.id,name:f.name,detached:!!f.detached})),
        notices:a.notices.map(n => ({id:n.id,category:categoryNames[n.category] || '原通知',demo:n.channelId==='local-demo',preview:n.text.slice(0,100) + (n.text.length > 100 ? '…' : '')})),
        entries:a.items.filter(i=>(!filter || i.origin.id===filter) && (!this.data.type || i.tab===this.data.type)),
        sourceOptions:a.choices,sourceIndex,sameName:a.sameName,enabled:gateway.isEnabled(),error:''
      })
    }catch(e){this.clearSummary();this.setData({...blank(),error:e.message})}
  },
  clearSummary(){this.snapshot=null;this.serial=(this.serial || 0) + 1;this.setData({...results(),busy:false})},
  chooseSource(e){
    const item=this.data.sourceOptions[Number(e.detail.value)]
    if(item){this.clearSummary();this.refresh(item.id)}
  },
  chooseType(e){
    const {id}=target(e)
    if(types.some(t=>t.id===id) && id!==this.data.type){this.clearSummary();this.setData({type:id});this.refresh()}
  },
  chooseMode(e){
    const modeIndex=Number(e.detail.value)
    if(summary.MODES[modeIndex]){this.clearSummary();this.setData({modeIndex,error:''})}
  },
  toggleSchedule(){this.setData({scheduleOpen:!this.data.scheduleOpen})},
  nav(url){wx.navigateTo({url,fail:()=>this.setData({error:'未能打开页面，请返回后重试。'})})},
  addNotice(){this.nav('/pages/inbox/index?courseId='+encodeURIComponent(this.courseId))},
  manageFiles(){this.nav('/pages/files/index?courseId='+encodeURIComponent(this.courseId))},
  openFile(e){try{
    const {id}=target(e), f=summary.archive(store.read(),this.courseId).files.find(row=>row.id===id)
    if (!f) throw Error('资料已移除或不再关联本课。')
    if (!f.detached && /\.txt$/i.test(f.name)) {
      const text=review.readTxt(wx.getFileSystemManager(),wx.env.USER_DATA_PATH,f)
      return this.setData({citation:{name:f.name,entries:[{id:f.id,page:'TXT 原文',text}]},error:''})
    }
    this.setData({error:''});material.openMaterial(f,wx,error=>this.setData({error}))
  }catch(e){this.setData({error:e.message})}},
  openNotice(e){try{
    const {id}=target(e)
    if(summary.archive(store.read(),this.courseId).notices.some(n=>n.id===id)) this.nav('/pages/inbox/index?noticeId='+encodeURIComponent(id))
  }catch(e){this.setData({error:e.message})}},
  openExcerpts(e){try{
    const s=store.read(), {id}=target(e), f=summary.archive(s,this.courseId).files.find(row=>row.id===id)
    if (!f) throw Error('资料已移除或不再关联本课。')
    const entries=review.entries(s,id)
    if(!entries.length) throw Error('这份资料还没有原文摘录。')
    this.setData({citation:{name:f.name,entries},error:''})
  }catch(e){this.setData({error:e.message})}},
  openCitation(e){try{
    const s=store.read(), {id}=target(e), item=this.data.answers.find(a=>a.id===id)
    if(!item || !this.snapshot) return
    summary.verifySources(s,this.snapshot)
    if(item.kind==='notice') return this.openNotice({currentTarget:{dataset:{id:item.recordId}}})
    const f=review.source(s,item.recordId), entry=review.entries(s,item.recordId).find(e=>e.id===item.excerptId)
    this.setData({citation:{name:f.name,entries:[entry]},error:''})
  }catch(e){this.clearSummary();this.setData({error:e.message})}},
  closeCitation(){this.setData({citation:null})},
  async generate(){
    if(this.data.busy) return
    this.clearSummary()
    const token=this.serial, current=()=>token===this.serial
    this.setData({busy:true,error:''})
    try{
      if(!gateway.isEnabled()) throw Error('模型未配置。仍可在本机查看通知、摘录与原件。')
      const mode=summary.MODES[this.data.modeIndex], filter=this.data.sourceOptions[this.data.sourceIndex] || summary.SOURCE_ALL
      const snap=summary.scope(store.read(),this.courseId,filter.id,mode.id)
      const agreed=await sendConsent(`只将当前来源筛选下的 ${snap.rows.length} 段通知原文或资料摘录（${snap.chars} 字）、临时编号及摘要指令发送给 campusAgent 与配置的模型服务。不发送原文件、截图、路径或其他课程记录。${snap.partial?'本次仅覆盖部分原文。':''}`)
      if(!current() || !agreed) return
      summary.verifySources(store.read(),snap)
      const result=await gateway.callAgent('review',summary.payload(snap))
      if(!current()) return
      const answers=summary.answers(store.read(),snap,result)
      this.snapshot=snap
      this.setData({answers,summaryNote:answers.length ? `已生成 ${answers.length} 条。${snap.partial?'仅覆盖本次选入的部分原文。':''}模型表述请对照引文核对。` : '没有足够原文证据，未生成摘要。'})
    }catch(e){if(current())this.setData({error:e.message || '未能生成摘要，原文未变更。'})}
    finally{if(current())this.setData({busy:false})}
  }
})
