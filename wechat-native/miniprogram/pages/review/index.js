const store = require('../../core/store')
const review = require('../../core/review')

const evidence = require('../../core/study-evidence')
const model = require('../../core/study-request')
function chunks(text) {
  const rows = [], lines = text.split(/\r\n|\n|\r/)
  let start = 1, buf = ''
  function flush(end) { if (buf.trim()) rows.push({label:`第 ${start}–${end} 行`, text:buf.trim()}); buf = '' }
  lines.forEach((line,i) => {
    if (buf && buf.length + line.length + 1 > 1500) { flush(i); start=i+1 }
    if (line.length > 1500) {
      const chars = Array.from(line)
      for (let p=0;p<chars.length;p+=750) rows.push({label:`第 ${i+1} 行（片段 ${1+p/750}）`,text:chars.slice(p,p+750).join('')})
      start=i+2
    } else { buf += (buf ? '\n' : '') + line }
  }); flush(lines.length); return rows
}
Page({
  data:{files:[],idx:-1,fileId:'',key:'',name:'',canRead:false,page:'',text:'',question:'',entries:[],hits:[],outline:[],mode:'',chunks:[],chunkIdx:0,error:''},
  onLoad(options){ this.initialId = options && options.fileId },
  onShow(){ try { this.refresh() } catch(e) { this.setData({fileId:'',key:'',name:'',idx:-1,files:[],entries:[],chunks:[],page:'',text:''}); this.fail(e) } },
  invalidate(){ this.serial=(this.serial||0)+1;this.setData({busy:false,answers:[],mode:''}) },
  onHide(){this.invalidate()},onUnload(){this.serial=(this.serial||0)+1},
  openReminders(){wx.navigateTo({url:'/pages/reminders/index?fileId='+encodeURIComponent(this.data.fileId)})},
  async ask(e){
    this.invalidate();const serial=this.serial, same=()=>serial===this.serial
    try{
      const s=store.read(),f=this.current(s), outline=e.currentTarget.dataset.mode==='outline',q=this.data.question.trim()
      if(!outline && !q)throw Error('请先输入复习问题。')
      const snap=evidence.scope(s,f.id,q)
      this.setData({error:'',busy:true})
      const question=(outline?'请仅基于摘录列复习提纲。主题：':'请仅基于摘录回答：')+q+'。证据不足请返回空列表，不自行编写页码。'
      const result=await model.request('review',snap,question,same)
      if(same() && result)this.setData({answers:evidence.answers(store.read(),snap,result),mode:'model'})
    }catch(err){if(same())this.fail(err)}finally{if(same())this.setData({busy:false})}
  },
  refresh(){
    this.invalidate();this.setData({enabled:model.isEnabled()})
    const state=store.read(), files=state.files
    const id=this.initialId || this.data.fileId; this.initialId=''
    const f=review.source(state,id) || (!id && files[0]) || null
    const key=f ? review.signature(f) : '', changed=key!==this.data.key
    this.setData({files:files.map(x=>({id:x.id,name:x.name})),idx:files.indexOf(f),fileId:f ? f.id : '',key,name:f ? f.name : '',detached:!!(f && f.detached),canRead:!!(f && f.path && /\.txt$/i.test(f.name)),entries:f ? review.entries(state,f.id) : [],hits:[],outline:[],mode:'',...(changed ? {page:'',text:'',chunks:[],chunkIdx:0,error:id && !f ? '原资料已删除，请重新选择。' : ''} : {})})
  },
  choose(e){ const f=this.data.files[Number(e.detail.value)]; if(f){this.initialId=f.id;this.refresh()} },
  input(e){const k=e.currentTarget.dataset.key;if(k==='question')this.invalidate(); if(['text','page','question'].includes(k)) this.setData({[k]:e.detail.value,error:'',...(k==='question'?{hits:[],outline:[],mode:''}:{})})},
  fail(e){this.setData({error:e.message || e.errMsg || '操作失败，请重试。',mode:'',hits:[],outline:[]})},
  current(s){const f=review.source(s,this.data.fileId);if(!f || review.signature(f)!==this.data.key){this.refresh();throw Error('来源资料已变更，请重新选择并核对摘录。')}return f},
  loadTxt(){try{ const f=this.current(store.read()); const list=chunks(review.readTxt(wx.getFileSystemManager(),wx.env.USER_DATA_PATH,f));this.setData({chunks:list,chunkIdx:0,error:''}); }catch(e){this.fail(e)}},
  chooseChunk(e){this.setData({chunkIdx:Number(e.detail.value)})},
  useChunk(){const part=this.data.chunks[this.data.chunkIdx]; if(part)this.setData({text:part.text,page:part.label,error:''})},
  save(){try{const d=this.data;store.update(s=>review.add(s,d.fileId,d.key,d.page,d.text,store.id()));this.setData({page:'',text:'',error:''});this.refresh();wx.showToast({title:'摘录已保存',icon:'success'})}catch(e){this.fail(e)}},
  remove(e){const id=e.currentTarget.dataset.id, key=this.data.key;wx.showModal({title:'删除这条摘录？',content:'不会删除原始资料。',success:r=>{if(!r.confirm)return;try{store.update(s=>{s.excerpts=(s.excerpts || []).filter(x=>!(x.id===id && x.sourceKey===key))});this.refresh()}catch(err){this.fail(err)}}})},
  retrieve(e){this.invalidate();try{const s=store.read(),f=this.current(s),q=this.data.question,mode=e.currentTarget.dataset.mode;if(mode==='search' && !review.keywords(q).length)throw Error('请输入原文中可能出现的关键词。');this.setData({mode,error:'',hits:mode==='search'?review.search(s,f.id,q):[],outline:mode==='outline'?review.outline(s,f.id,q):[]})}catch(err){this.fail(err)}}
})
