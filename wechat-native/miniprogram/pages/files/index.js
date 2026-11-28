const store = require('../../core/store')
const m = require('./material')
const indexer=require('../../core/material-index'),review=require('../../core/review')
const {extractPdf}=require('../../core/pdf-client')
const config=require('../../config')
const {options,sourceName}=require('../../core/source-labels')
const sourceOptions=options.filter(o=>o.id)
const defaultSource=sourceOptions.findIndex(o=>o.id==='wechat')
const deps = () => ({store,fs:wx.getFileSystemManager(),root:wx.env.USER_DATA_PATH})
const sizeText = n => n < 1024 ? `${n} B` : n < 1048576 ? `${Math.ceil(n/1024)} KiB` : `${(n/1048576).toFixed(1)} MiB`
function message(e) {
  const s = String(e.errMsg || e.message || '')
  if (/quota|limit|space|storage full|ENOSPC/i.test(s)) return '本机存储空间不足，请清理后再试。'
  if (/no such|not exist|enoent/i.test(s)) return '本机找不到原文件，请从微信会话重新导入。'
  return /[\u4e00-\u9fff]/.test(s) ? s : '操作未完成，请检查微信权限、设备空间和文件类型后再试。'
}
Page({
  data:{q:'',rows:[],courses:[],tasks:[],ci:0,ti:0,busy:false,error:'',total:'0 B',count:0,info:'',extracting:false,sourceOptions,sourceIndex:defaultSource,folderName:''},
  onLoad(q={}){this.folderCourseId=q.courseId||''},
  onShow(){this.refresh()},
  source(e){const i=Number(e.detail.value);if(sourceOptions[i])this.setData({sourceIndex:i})},
  showAll(){this.folderCourseId='';this.refresh()},
  refresh(courseId,taskId){
    try {
      const s=store.read(), d=this.data
      const folder=s.courses.find(c=>c.id===this.folderCourseId)
      if (courseId === undefined) courseId=(d.courses[d.ci] || {}).id ?? (folder && folder.id)
      if (taskId === undefined) taskId=(d.tasks[d.ti] || {}).id
      const courses=[{id:'',name:'不关联课程'},...s.courses.map(c=>({id:c.id,name:c.name || c.title}))]
      const ci=Math.max(0,courses.findIndex(c=>c.id===courseId)); courseId=courses[ci].id
      const tasks=[{id:'',name:'不关联任务'},...s.tasks.filter(t=>!courseId || !t.courseId || t.courseId===courseId).map(t=>({id:t.id,name:t.title}))]
      this.setData({courses,tasks,ci,ti:Math.max(0,tasks.findIndex(t=>t.id===taskId)),folderName:folder?folder.name:'',total:sizeText(m.used(s.files)),count:s.files.length,rows:m.search(folder?s.files.filter(f=>f.courseId===folder.id):s.files,d.q).map(f=>({id:f.id,name:f.name,source:sourceName(f),indexable:!f.detached && /\.(txt|pdf)$/i.test(f.name),sections:review.entries(s,f.id).length,sizeText:f.detached?'仅摘录 · 原件未迁移':sizeText(f.size),course:(courses.find(c=>c.id===f.courseId)||{}).name || '课程已移除',task:(s.tasks.find(t=>t.id===f.taskId)||{}).title || (f.taskId?'任务已移除':'不关联任务')}))})
    } catch(e){this.setData({error:message(e)})}
  },
  query(e){this.setData({q:e.detail.value});this.refresh()},
  course(e){this.refresh(this.data.courses[Number(e.detail.value)].id,'')},
  task(e){this.setData({ti:Number(e.detail.value)})},
  add(){
    if(this.data.busy) return
    const {courses,tasks,ci,ti,sourceIndex}=this.data
    if (!courses[ci] || !tasks[ti]) return this.refresh()
    this.setData({busy:true,error:''})
    try {wx.chooseMessageFile({count:1,type:'file',success:r=>{
      try { const id=m.save(deps(),r.tempFiles[0],courses[ci].id,tasks[ti].id,sourceOptions[sourceIndex].id);this.setData({info:'已保存原件。'});if(/\.txt$/i.test(r.tempFiles[0].name))this.indexFile(id);wx.showToast({title:'已保存到本机'}) } catch(e){this.setData({error:message(e)})} this.refresh()
    },fail:e=>{if(!/cancel/i.test(e.errMsg)) this.setData({error:message(e)})},complete:()=>this.setData({busy:false})})} catch(e){this.setData({busy:false,error:message(e)})}
  },
  open(e){try {
    this.setData({error:''});const f=store.read().files.find(v=>v.id===e.currentTarget.dataset.id)
    m.openMaterial(f,wx,error=>this.setData({error}))
  }catch(e){this.setData({error:message(e)})}},
  remove(e){const id=e.currentTarget.dataset.id;wx.showModal({title:'删除本机资料？',content:'文件及其复习摘录将一起移除，不影响微信会话中的原件。',confirmText:'删除',success:r=>{if(!r.confirm)return;try{m.remove(deps(),id);this.setData({error:''})}catch(e){this.setData({error:message(e)})}this.refresh()}})},
  extract(e){this.indexFile(e.currentTarget.dataset.id)},
  async indexFile(id){if(this.data.extracting)return;this.setData({extracting:true,error:''});try{const f=store.read().files.find(x=>x.id===id);if(!f||!m.owned(wx.env.USER_DATA_PATH,f))throw Error('无法验证本机原件。');let rows,partial=false;if(/\.txt$/i.test(f.name)){rows=indexer.lines(review.readTxt(wx.getFileSystemManager(),wx.env.USER_DATA_PATH,f))}else if(/\.pdf$/i.test(f.name)){if(!config.cloudEnv)throw Error('PDF 文本服务未配置，原件已保留；可选择 UTF-8 TXT 在本机自动提取。');const consent=await new Promise((resolve,reject)=>wx.showModal({title:'提取 PDF 资料？',content:'将所选 PDF 发送到本项目的微信云托管解析服务，按页提取文字。不会自动发给外部模型。',success:r=>resolve(r.confirm),fail:reject}));if(!consent)return;const data=await extractPdf(f.path,'excerpts');rows=indexer.pages(data);partial=data.truncated||!!(data.scanPages&&data.scanPages.length)}else throw Error('此格式目前支持手动摘录。');const n=indexer.commit(store,f,rows);this.setData({info:rows.length?`可供复习和提醒使用，新增 ${n} 段带出处原文。${partial?'部分页无可提取文字或超出上限。':''}`:'此文档没有可提取的原文。'});this.refresh()}catch(e){this.setData({error:'原件保留。'+message(e)})}finally{this.setData({extracting:false})}},
  review(e){const id=e.currentTarget.dataset.id;wx.navigateTo({url:'/pages/review/index'+(id?'?fileId='+encodeURIComponent(id):'')})},
  reminders(e){wx.navigateTo({url:'/pages/reminders/index?fileId='+encodeURIComponent(e.currentTarget.dataset.id)})}
})
