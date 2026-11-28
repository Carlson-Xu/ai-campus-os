'use strict'
const p = require('../../core/learning-profile')
const store = require('../../core/store')
function summary(text) {
  const {timeRules,invalidLines} = p.preview(text)
  return `识别 ${timeRules.length} 条时间规则` + (invalidLines.length ? `；第 ${invalidLines.slice(0,8).join('、')} 行等格式未识别，仅保留原文。` : '。')
}
Page({
  data:{text:'',dirty:false,broken:false,message:'',stats:'',pending:null,busy:false,periods:p.PERIODS,period:0,kinds:['偏好：优先安排学习','禁止：不安排学习'],kind:0,start:'19:00',end:'20:00',habit:''},
  onShow(){try {
    const saved=p.readMarkdown(store.read())
    if(!this.data.dirty){this.base=saved;this.setData({text:saved,stats:summary(saved),broken:false})}
    else if(saved!==this.base)this.setData({message:'档案已在其他页面更新。请先复制草稿，再重新载入。'})
  } catch(e){this.setData({broken:true});this.error(e)}},
  error(e){this.setData({message:String(e.message||e.errMsg||e)})},
  draft(text){try {this.setData({stats:summary(text),text,dirty:text!==this.base,message:''});this.guardLeave()}catch(e){this.error(e)}},
  guardLeave(){try {if(this.data.dirty && wx.enableAlertBeforeUnload)wx.enableAlertBeforeUnload({message:'草稿尚未保存，确定离开？'});else if(wx.disableAlertBeforeUnload)wx.disableAlertBeforeUnload()}catch(_){}},
  edit(e){this.draft(e.detail.value)},
  save(){try {if(this.data.broken)return;const text=p.checked(this.data.text);store.update(s=>{if(p.readMarkdown(s)!==this.base)throw Error('已发现更新，未覆盖。请先复制草稿，再重新载入。');s[p.FIELD]=text});this.base=text;this.setData({dirty:false,message:'已保存到本机。'});this.guardLeave()}catch(e){this.error(e)}},
  reload(){wx.showModal({title:'重新载入本机档案？',content:'将丢弃当前草稿，读取上一次保存的版本。',success:r=>{if(r.confirm){this.setData({dirty:false,pending:null,message:''});this.onShow();this.guardLeave()}}})},
  interview(){if(this.data.dirty || this.data.pending!==null)return this.setData({message:'请先保存草稿并完成或取消导入，再打开访谈。'});wx.navigateTo({url:'/pages/habit-interview/index',fail:e=>this.error(e)})},
  select(e){const k=e.currentTarget.dataset.key;if(['period','kind','start','end','habit'].includes(k))this.setData({[k]:e.detail.value})},
  addRule(){try {const d=this.data,line=p.makeRule(Number(d.kind)===0?'prefer':'avoid',p.PERIODS[d.period],d.start,d.end),next=p.appendLine(d.text,line);if(p.preview(next).timeRules.length===p.preview(d.text).timeRules.length)throw Error('请先关闭正文中的代码围栏，再添加规则。');this.draft(next)}catch(e){this.error(e)}},
  addHabit(){try {const habit=this.data.habit.trim().replace(/[\r\n]+/g,' ');if(!habit)throw Error('请先写一句习惯。');this.draft(p.appendLine(this.data.text,'- 习惯：'+habit));this.setData({habit:''})}catch(e){this.error(e)}},
  choose(){if(this.data.busy)return;this.setData({busy:true,pending:null});try {wx.chooseMessageFile({count:1,type:'file',extension:['md','markdown','txt'],success:r=>{try {const f=r.tempFiles[0];if(!f||!(/\.(md|markdown|txt)$/i.test(f.name)))throw Error('请选择 .md、.markdown 或 .txt 文件。');const fs=wx.getFileSystemManager(),size=fs.statSync(f.path).size;if(!Number.isFinite(size)||size>p.LIMIT*4)throw Error('文件过大或无法检查大小。');const text=p.checked(fs.readFileSync(f.path,'utf8'));this.setData({pending:text,pendingName:f.name,pendingStats:summary(text),message:''})}catch(e){this.error(e)}},fail:e=>this.error(e),complete:()=>this.setData({busy:false})})}catch(e){this.setData({busy:false});this.error(e)}},
  accept(){if(this.data.pending===null)return;this.draft(this.data.pending);this.setData({pending:null,message:'文件已放入草稿；点「保存到本机」后才会替换原档案。'})},
  cancel(){this.setData({pending:null,message:'已取消导入，草稿未更改。'})},
  copy(){try {wx.setClipboardData({data:p.checked(this.data.text),success:()=>this.setData({message:'当前草稿已复制。请仅粘贴到可信位置。'}),fail:e=>this.error(e)})}catch(e){this.error(e)}},
  exportFile(){if(this.data.busy)return;let path,fs;const finish=()=>{if(path && fs)try{fs.unlinkSync(path)}catch(_){}this.setData({busy:false})};try {
    if(typeof wx.shareFileMessage!=='function')throw Error('当前微信版本不支持分享文件，请复制 Markdown。')
    this.setData({busy:true});fs=wx.getFileSystemManager();path=wx.env.USER_DATA_PATH+'/learning-profile-'+store.id()+'.md';fs.writeFileSync(path,p.checked(this.data.text),'utf8');wx.shareFileMessage({filePath:path,fileName:'学习习惯.md',success:()=>this.setData({message:'已分享当前草稿的 Markdown 文件。'}),fail:e=>this.error(e),complete:finish})
  }catch(e){finish();this.error(e)}}
})
