const store=require('../../core/store')
const {extractPdf,LIMIT}=require('../../core/pdf-client')
const {drafts,addReviewed,parities}=require('../../core/pdf-courses')
Page({
  data:{busy:false,rows:[],error:'',summary:'',days:['周一','周二','周三','周四','周五','周六','周日'],parities:['每周','单周','双周']},
  onUnload(){this.gone=true},
  choose(){if(this.data.busy)return
    wx.chooseMessageFile({count:1,type:'file',extension:['pdf'],success:res=>{
      const f=res.tempFiles[0];if(!f || !/\.pdf$/i.test(f.name) || f.size>LIMIT){this.setData({error:'请选择不超过 64 KiB 的 PDF。'});return}
      wx.showModal({title:'发送到 PDF 解析服务？',content:'仅将所选 PDF 发送至本小程序的私有云托管解析，不发给第三方模型。'+(this.data.rows.length?'继续会替换当前候选。':''),confirmText:'同意解析',success:r=>{if(r.confirm)this.parse(f)}})
    },fail:e=>{if(!/cancel/i.test(e.errMsg||''))this.setData({error:'无法打开文件选择器，请重试。'})}})
  },
  async parse(f){if(this.data.busy)return;this.setData({busy:true,error:'',rows:[],summary:''});try{
    const r=await extractPdf(f.path), rows=drafts(r.candidates,store.read().settings.periods)
    if(!this.gone)this.setData({rows,summary:`${f.name} · ${r.pages} 页，${rows.length} 条候选。`+(r.skipped?` ${r.skipped} 行未匹配（含表头）。`:'')+(r.scanPages.length?` 无文字页：${r.scanPages.join('、')}。未配置 OCR。`:'')+(!rows.length?' 未识别此排版，可返回课表手动添加。':' 请对照 PDF 逐条复核，缺失的周次或时间需补齐。')})
  }catch(e){if(!this.gone)this.setData({error:e.message})}finally{if(!this.gone)this.setData({busy:false})}},
  edit(e){const {i,k}=e.currentTarget.dataset, v=e.detail.value, prefix='rows['+i+'].';let patch={[prefix+'selected']:false,error:''}
    if(k==='weekday')patch[prefix+k]=Number(v)+1
    else if(k==='parity'){patch[prefix+k]=parities[v];patch[prefix+'parityIndex']=Number(v)}
    else patch[prefix+k]=v
    this.setData(patch)
  },
  select(e){this.setData({['rows['+e.currentTarget.dataset.i+'].selected']:e.detail.value,error:''})},
  save(){try{let n;store.update(s=>{n=addReviewed(s,this.data.rows,store.id)});this.setData({rows:[],summary:`已将 ${n} 条课程写入课表，可返回查看。`,error:''})}catch(e){this.setData({error:e.message})}}
})
