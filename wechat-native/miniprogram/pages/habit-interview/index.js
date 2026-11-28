const interview=require('../../core/habit-interview')
const agent=require('../../core/agent-api')
const store=require('../../core/store')
function preview(row,text){let md='',issue='';try{md=interview.markdown(row,text)}catch(e){issue=e.message}return {...row,md,issue}}
Page({
  data:{narrative:'',items:[],loading:false,message:'',error:'',online:false},
  onShow(){this.setData({online:agent.isEnabled()})},
  onUnload(){this.token=(this.token||0)+1},
  changeNarrative(e){this.token=(this.token||0)+1;this.setData({narrative:e.detail.value,items:[],message:'',error:'',loading:false})},
  async propose(){
    if(this.data.loading)return
    const text=this.data.narrative,token=this.token=(this.token||0)+1
    try{
      const p=interview.payload(text);this.setData({loading:true,items:[],error:'',message:''})
      const response=await agent.callAgent('habit',p);if(this.token!==token)return
      const items=interview.rows(response,text).map(r=>preview(r,text));this.setData({items,message:items.length?'请逐项核对，未确认的建议不会写入。':'没有提取到有依据的建议。可修改叙述或仅保存原话。'})
    }catch(e){if(this.token===token)this.setData({error:e.message||'模型暂不可用。可仅保存原话。'})}finally{if(this.token===token)this.setData({loading:false})}
  },
  original(){this.token=(this.token||0)+1;try{const text=this.data.narrative;this.setData({items:interview.original(text).map(r=>preview(r,text)),loading:false,error:'',message:'这是本地原话预览，不发送模型，也不会生成时间规则。'})}catch(e){this.setData({items:[],loading:false,error:e.message})}},
  revise(e){this.changeRow(e,{title:e.detail.value})},
  toNote(e){this.changeRow(e,{kind:'note'})},
  changeRow(e,patch){const id=Number(e.currentTarget.dataset.id);this.setData({items:this.data.items.map(r=>r.id===id&&r.status==='pending'&&r.source==='model'?preview({...r,...patch},this.data.narrative):r)})},
  reject(e){const id=Number(e.currentTarget.dataset.id);this.setData({items:this.data.items.map(r=>r.id===id&&r.status==='pending'?{...r,status:'rejected'}:r),error:''})},
  confirm(e){const id=Number(e.currentTarget.dataset.id),row=this.data.items.find(r=>r.id===id);if(!row||row.status!=='pending')return
    try{store.update(s=>interview.saveConfirmed(s,row,this.data.narrative));this.setData({items:this.data.items.map(r=>r.id===id?{...r,status:'saved'}:r),error:'',message:'已将此项追加到学习档案。'})}catch(e){this.setData({error:e.message})}
  }
})
