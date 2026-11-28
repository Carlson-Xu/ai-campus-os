const store = require('../../core/store')
const S = require('../../core/schedule')
const kinds=['固定安排','实验','考试','自习','急事'], codes=['fixed','lab','exam','study','urgent']
function earliest(date){const now=new Date(),today=S.localDate(now);return date<today?1440:date===today?now.getHours()*60+now.getMinutes()+(now.getSeconds()>0?1:0):0}
const H=require('../../core/adaptive-plan')
const P=require('../../core/smart-plan')
const agent=require('../../core/agent-api')
function clear(page){page.epoch=(page.epoch||0)+1;page.setData({generated:false,choices:[],preview:[],chosen:'',cloudNote:'',busy:false,error:''})}
Page({
 data:{date:'',timeline:[],preview:[],choices:[],prefs:P.defaults,goals:P.goals,generated:false,editing:false,kinds,error:''},
 onHide(){clear(this)},
 onShow(){this.refresh(this.data.date || S.localDate(new Date()))},
 refresh(date){clear(this);this.setData({enabled:agent.isEnabled()});try{const s=store.read(), courses=S.occurrences(s,date), timeline=courses.map(c=>({key:'c:'+c.id+':'+c.sourceDate,title:c.name,start:c.start,end:c.end,type:c.moved?'调课':'课程',note:c.location||''}))
   for(const b of s.blocks.filter(v=>v.date===date)){const others=Object.assign({},s,{blocks:s.blocks.filter(v=>v.id!==b.id)});const clashes=H.conflictsForBlock(others,b);timeline.push(Object.assign({},b,{key:'b:'+b.id,type:b.kind==='urgent'?'急事':kinds[codes.indexOf(b.kind)] || '安排',editable:true,note:[b.courseId?'课内自习 · '+b.courseName+' '+b.room:'',clashes.length?'冲突：'+clashes.join('、'):''].filter(Boolean).join('；')}))}
   timeline.sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end));this.setData({date,timeline,termStart:s.settings.termStart,sleep:s.settings.sleepStart+'–'+s.settings.sleepEnd,generated:false,preview:[],editing:false,error:''})
 }catch(e){this.setData({error:e.message,generated:false,preview:[]})}},
 select(e){this.refresh(e.detail.value)},step(e){this.refresh(S.shift(this.data.date,Number(e.currentTarget.dataset.n)))},
 editBlock(e){clear(this);const id=e.currentTarget.dataset.id;try{const s=store.read(),b=id?s.blocks.find(v=>v.id===id):{id:'',title:'',date:this.data.date,start:'14:00',end:'15:00',taskId:'',kind:'fixed'};if(!b)throw Error('该安排已被删除。');this.editSnapshot=JSON.stringify(b);const taskChoices=[{id:'',title:'不关联任务'},...s.tasks.filter(t=>!t.done || t.id===b.taskId)];this.setData({taskChoices,taskIndex:Math.max(0,taskChoices.findIndex(v=>v.id===b.taskId)),form:b,kindIndex:Math.max(0,codes.indexOf(b.kind)),editing:true,preview:[],generated:false,error:''})}catch(err){this.setData({error:err.message})}},
 field(e){this.setData({['form.'+e.currentTarget.dataset.key]:e.detail.value})},
 task(e){const i=Number(e.detail.value);this.setData({taskIndex:i,'form.taskId':this.data.taskChoices[i].id})},
 kind(e){this.setData({'form.kind':codes[e.detail.value],kindIndex:Number(e.detail.value)})},
 close(){this.setData({editing:false,error:''})},
 save(){const f=this.data.form,b=Object.assign({},f,{id:f.id || store.id(),title:f.title.trim()});try{store.update(s=>{if(!b.title)throw Error('请填写安排名称。');if(b.taskId && !s.tasks.some(t=>t.id===b.taskId))throw Error('关联任务已删除，请重新选择。');const i=s.blocks.findIndex(v=>v.id===f.id);if(f.id&&i<0)throw Error('该安排已被删除。');if(i>=0){if(JSON.stringify(s.blocks[i])!==this.editSnapshot)throw Error('这条安排已变更，请关闭后重新编辑。');s.blocks.splice(i,1)}delete b.engine;delete b.movable;if(b.kind!=='study'||!(s.flexWindows||[]).some(w=>w.courseId===b.courseId&&w.date===b.date&&w.sourceDate===b.sourceDate&&w.start<=b.start&&w.end>=b.end)){for(const key of ['courseId','sourceDate','courseName','room'])delete b[key]}const hits=H.conflictsForBlock(s,b);if(hits.length)throw Error('不能保存：'+hits.join('、'));s.blocks.push(b)});this.refresh(b.date)}catch(e){this.setData({error:e.message})}},
 remove(e){const id=e.currentTarget.dataset.id;wx.showModal({title:'删除这条安排？',content:'不会删除关联任务。',success:r=>{if(!r.confirm)return;try{store.update(s=>{s.blocks=s.blocks.filter(v=>v.id!==id)});this.refresh(this.data.date)}catch(err){this.setData({error:err.message})}}})},
 pref(e){const key=e.currentTarget.dataset.key;clear(this);this.setData({['prefs.'+key]:key==='goal'?P.goals[Number(e.detail.value)]:e.detail.value})},
 generate(){clear(this);try{const date=this.data.date;this.floor=earliest(date);const choices=P.candidates(store.read(),date,this.data.prefs,this.floor);this.setData({choices,preview:choices.length?choices[0].blocks:[],chosen:choices.length?choices[0].id:'',generated:true,editing:false})}catch(e){this.setData({error:e.message})}},
 choose(e){const row=this.data.choices.find(c=>c.id===e.currentTarget.dataset.id);if(row)this.setData({chosen:row.id,preview:row.blocks})},
 askAI(){const {choices,prefs}=this.data;if(this.data.busy||!choices.length)return;const epoch=this.epoch
   wx.showModal({title:'发送候选摘要给云端模型？',content:'仅发送学习目标、时段、时长和各候选的时间摘要，不发送任务名称、备注或完整课表。模型只能推荐已有方案。',success:async r=>{if(!r.confirm||epoch!==this.epoch||this.data.busy)return;this.setData({busy:true,cloudNote:''});try{
     const goal=`${prefs.goal}；${prefs.start}–${prefs.end}，单段上限 ${prefs.session} 分钟，间休至少 ${prefs.rest} 分钟，总量上限 ${prefs.budget} 分钟。请选择一套完整方案并解释取舍。`
     const result=await agent.callAgent('plan',{goal,blocks:choices.map(c=>({id:c.id,label:c.summary}))});const rec=P.recommendation(choices,result);if(epoch!==this.epoch)return
     const row=choices.find(c=>c.id===rec.id);this.setData({cloudNote:`云端推荐「${row.label}」：${rec.explanation}。可自行选择下方方案。`})
   }catch(e){if(epoch===this.epoch)this.setData({cloudNote:'云端未给出建议：'+e.message+' 可继续使用本地候选。'})}finally{if(epoch===this.epoch)this.setData({busy:false})}}})},
 discard(){clear(this)},
 apply(){const {choices,chosen,date,prefs}=this.data,row=choices.find(c=>c.id===chosen);if(!row)return;try{store.update(s=>P.commit(s,date,prefs,this.floor,earliest(date),row,store.id));this.refresh(date);wx.showToast({title:'已加入日程',icon:'success'})}catch(e){clear(this);this.setData({error:e.message})}}
})
