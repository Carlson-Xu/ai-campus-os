const store=require('../../core/store')
const review=require('../../core/review')
const evidence=require('../../core/study-evidence')
const rules=require('../../core/reminders')
const model=require('../../core/study-request')
Page({
  data:{files:[],idx:-1,fileId:'',entries:0,candidates:[],saved:[],error:'',message:'',busy:false},
  onLoad(opts){this.initialId=opts&&opts.fileId},onShow(){this.reset(this.initialId||this.data.fileId);this.initialId=''},
  onHide(){this.invalidate()},onUnload(){this.serial=(this.serial||0)+1},
  invalidate(){this.serial=(this.serial||0)+1;this.setData({busy:false})},
  reset(id){
    this.invalidate();this.setData({error:'',message:'',candidates:[]})
    try{const s=store.read(),f=id?review.source(s,id):s.files[0],fileId=f?f.id:''
      this.setData({enabled:model.isEnabled(),files:s.files.map(({id,name})=>({id,name})),idx:s.files.indexOf(f),fileId,entries:f?review.entries(s,fileId).length:0,saved:s.reminders||[],error:id&&!f?'资料已移除，请重新选择。':''})
    }catch(e){this.setData({files:[],fileId:'',saved:[],error:e.message})}
  },
  choose(e){const f=this.data.files[Number(e.detail.value)];if(f)this.reset(f.id)},
  openReview(){wx.navigateTo({url:'/pages/review/index?fileId='+encodeURIComponent(this.data.fileId)})},
  async extract(e){
    this.invalidate();const serial=this.serial,same=()=>this.serial===serial,ai=e.currentTarget.dataset.mode==='model'
    this.setData({error:'',message:'',candidates:[],busy:true})
    try{const s=store.read(),snap=evidence.scope(s,this.data.fileId);let rows
      if(ai){const res=await model.request('remind',snap,'',same);if(!same()||!res)return;rows=rules.modelCandidates(store.read(),snap,res)}
      else rows=rules.offlineCandidates(s,snap)
      this.setData({candidates:rows,message:(ai?'模型候选':'离线规则结果')+' · 使用 '+snap.rows.length+' 条摘录。'+(rows.length?'逐条核对后才保存。':'未找到有行动证据的候选，不会创建提醒。')})
    }catch(err){if(same())this.setData({error:err.message||'提取失败，未保存提醒。'})}finally{if(same())this.setData({busy:false})}
  },
  edit(e){const {i,key}=e.currentTarget.dataset;if(!['title','date','time','allDay'].includes(key))return
    const rows=this.data.candidates.slice();if(!rows[i])return
    rows[i]={...rows[i],[key]:e.detail.value};this.setData({candidates:rows,error:''})
  },
  confirm(e){const i=Number(e.currentTarget.dataset.i), c=this.data.candidates[i];if(!c)return
    try{const s=store.update(state=>rules.confirm(state,c,store.id()));this.setData({saved:s.reminders,candidates:this.data.candidates.filter((_,j)=>j!==i),message:'已确认，打开小程序时可查看到期提醒。',error:''})}catch(err){this.setData({error:err.message})}
  },
  transition(e){try{const {id,status}=e.currentTarget.dataset,s=store.update(state=>rules.changeStatus(state,id,status));this.setData({saved:s.reminders,error:''})}catch(err){this.setData({error:err.message})}}
})
