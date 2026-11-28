const store = require('../../core/store')
const S = require('../../core/schedule')
const H = require('../../core/adaptive-plan')
const M = require('../../core/learning-profile')
const agent = require('../../core/agent-api')
const goalKeys = ['deadline','priority','short']
const goals = ['先保最近的截止时间','先做高优先级任务','先完成耗时短的小任务']
function clock() { const n = new Date(); return {date:S.localDate(n),time:('0'+n.getHours()).slice(-2)+':'+('0'+n.getMinutes()).slice(-2)} }
function occurrences(s,date) { return S.occurrences(s,date).map(c=>({...c,key:c.id+'|'+c.sourceDate})) }
function fail(page,e) { page.setData({error:e.message || '操作未完成，请重试。'}) }
function invalidate(page,extra) {
 page.epoch=(page.epoch||0)+1;page.plan=null;page.aiPlan=null
 page.setData(Object.assign({generated:false,applied:false,busy:false,aiNote:'',aiReady:false,error:'',includeMd:false,localMd:'',excerpt:''},extra))
}
function showPlan(page,p) {
 page.plan=p
 page.setData({generated:true,added:p.add,removed:p.remove,gaps:p.gaps,questions:p.questions||[],conflicts:p.conflicts,error:''})
}
function choiceSummary(p,i) {
 const study=p.add.filter(b=>b.kind==='study'), mins=study.reduce((n,b)=>n+S.minute(b.end)-S.minute(b.start),0)
 const dates=[...new Set(study.map(b=>b.date))], gap=p.gaps.reduce((n,g)=>n+g.minutes,0)
 return {id:goalKeys[i],label:`${goals[i]}；跨 ${dates.length} 个学习日，新排 ${study.length} 段、${mins} 分钟；撤换 ${p.remove.length} 段，仍欠 ${gap} 分钟，冲突 ${p.conflicts.length} 项。`}
}
Page({
 data:{goals,goalIndex:0,days:'7',ready:false,enabled:false,courseDate:'',courses:[],windows:[],windowCourse:null,tasks:[],withUrgent:false,autoOnce:false,urgentTitle:'',urgentDate:'',urgentStart:'14:00',urgentEnd:'15:00',generated:false,applied:false,busy:false,includeMd:false,excerpt:'',error:''},
 onShow(){const {date}=clock();invalidate(this,{ready:false,enabled:agent.isEnabled(),autoOnce:false,urgentDate:this.data.urgentDate||date});this.reload(this.data.courseDate||date)},
 onHide(){invalidate(this,{autoOnce:false})},onUnload(){invalidate(this,{autoOnce:false})},
 reload(date){try{const s=store.read();this.setData({ready:true,courseDate:date,courses:occurrences(s,date),windowCourse:null,windows:(s.flexWindows||[]).filter(w=>w.date===date).map(w=>({...w,name:(s.courses.find(c=>c.id===w.courseId)||{}).name||'已移除的课程'})),tasks:s.tasks.filter(t=>!t.done).map(t=>({id:t.id,title:t.title,selfStudy:t.selfStudy===true}))})}catch(e){this.setData({ready:false});fail(this,e)}},
 field(e){const k=e.currentTarget.dataset.field;const v=e.detail.value;invalidate(this,{[k]:v,...(k==='withUrgent'||(k.startsWith('urgent')&&this.data.autoOnce)?{autoOnce:false}:{})})},
 goal(e){invalidate(this,{goalIndex:Number(e.detail.value)})},
 changeDate(e){invalidate(this);this.reload(e.detail.value)},
 selectCourse(e){const c=this.data.courses[Number(e.currentTarget.dataset.index)];if(c)invalidate(this,{windowCourse:c,winStart:c.start,winEnd:c.end})},
 writeRule(fn){invalidate(this);try{store.update(fn);this.reload(this.data.courseDate)}catch(e){this.reload(this.data.courseDate);fail(this,e)}},
 saveWindow(){const {windowCourse:c,courseDate:date,winStart:start,winEnd:end}=this.data;if(!c)return
  this.writeRule(s=>{const actual=occurrences(s,date).find(x=>x.key===c.key);if(!actual||actual.start!==c.start||actual.end!==c.end)throw Error('课次已更改，请重新选择。');if(!(S.minute(start)<S.minute(end)&&actual.start<=start&&end<=actual.end))throw Error('自习时段须在所选课次内，且开始早于结束。');if(s.flexWindows.some(w=>w.courseId===c.id&&w.sourceDate===c.sourceDate&&w.date===date&&w.start<end&&start<w.end))throw Error('此课次已有重叠许可。');s.flexWindows.push({id:store.id(),date,start,end,courseId:c.id,sourceDate:c.sourceDate})})},
 removeWindow(e){const id=e.currentTarget.dataset.id;this.writeRule(s=>{s.flexWindows=s.flexWindows.filter(w=>w.id!==id)})},
 toggleTask(e){const id=e.currentTarget.dataset.id,checked=e.detail.value===true;this.writeRule(s=>{const t=s.tasks.find(t=>t.id===id&&!t.done);if(!t)throw Error('任务已变更，请重新选择。');t.selfStudy=checked})},
 generate(){const d=this.data,auto=d.withUrgent&&d.autoOnce;invalidate(this,{autoOnce:false});try{
   const days=Number(d.days);if(!Number.isInteger(days)||days<1||days>60)throw Error('安排天数应为 1–60 的整数。');const req={...clock(),days,goal:goalKeys[d.goalIndex]};if(d.withUrgent){req.urgent={title:d.urgentTitle.trim(),date:d.urgentDate,start:d.urgentStart,end:d.urgentEnd};if(!req.urgent.title)throw Error('请填写急事名称。')}
   const p=H.preview(store.read(),req);this.request=req;showPlan(this,p)
   if(auto&&!p.conflicts.length){const epoch=this.epoch,u=req.urgent;wx.showModal({title:'确认急事并立即应用？',content:`${u.title}\n${u.date} ${u.start}–${u.end}\n此次授权将立即写入以上变化：新增 ${p.add.length} 段，撤换 ${p.remove.length} 段，仍欠 ${p.gaps.reduce((n,g)=>n+g.minutes,0)} 分钟。取消只保留预览。`,confirmText:'确认应用',success:r=>{if(r.confirm&&epoch===this.epoch&&this.plan===p)this.apply()}})}
  }catch(e){fail(this,e)}},
 discard(){invalidate(this)},
 apply(){const p=this.plan;if(!p||this.data.applied||p.conflicts.length)return;try{store.update(s=>H.apply(s,p,clock(),store.id));this.epoch++;this.plan=null;this.setData({applied:true,busy:false,autoOnce:false,includeMd:false,localMd:'',excerpt:'',error:''});wx.showToast({title:'已应用排程',icon:'success'})}catch(e){invalidate(this);fail(this,e)}},
 toggleMd(e){this.epoch++;try{const includeMd=e.detail.value===true;this.setData({includeMd,localMd:includeMd?M.readMarkdown(store.read()):'',excerpt:'',busy:false,aiNote:'',aiReady:false,error:''})}catch(e2){fail(this,e2)}},
 excerpt(e){this.epoch++;this.setData({excerpt:e.detail.value,busy:false,aiNote:'',aiReady:false,error:''})},
 useAI(){if(!this.data.aiReady||!this.aiPlan)return;const p=this.aiPlan;try{if(H.preview(store.read(),p.request).snapshot!==p.snapshot)throw Error('本地约束已变更，请重新生成。');invalidate(this,{goalIndex:goalKeys.indexOf(p.request.goal)});this.request=p.request;showPlan(this,p)}catch(e){invalidate(this);fail(this,e)}},
 askAI(){if(!this.plan||this.data.busy||!agent.isEnabled())return
  try{const s=store.read(),plans=goalKeys.map(goal=>H.preview(s,{...this.request,goal})),active=plans[this.data.goalIndex];if(active.snapshot!==this.plan.snapshot)throw Error('本地约束已变更，请重新生成预览后比较。');const blocks=plans.map(choiceSummary);const selected=this.data.includeMd?this.data.excerpt:'';if(this.data.includeMd&&(!selected.trim()||selected.length>2000||!M.readMarkdown(s).includes(selected)))throw Error('请粘贴 1–2000 字连续档案原文，或关闭附带档案。');const partial=active.gaps.slice(0,5).map((g,i)=>`匿名任务${i+1}（${g.due||'无截止'}）：本轮需 ${g.needed}、已排 ${g.allocated}、欠 ${g.minutes} 分钟。`).join('');const epoch=this.epoch,goal=`当前目标：${goals[this.data.goalIndex]}。请比较三种本地策略，不改动日程。需要补估时 ${(active.questions||[]).length} 项。${partial}若欠时，请说明缺口并询问本人如何取舍，不可声称已全部排完。`;const payload={goal,blocks};this.setData({busy:true,error:'',aiNote:'',aiReady:false});wx.showModal({title:'发送以下内容给云端？',content:[goal,...blocks.map(b=>b.label),selected?'选中的档案原文：\n'+selected:'不附带学习档案。'].join('\n'),success:async r=>{if(epoch!==this.epoch)return;if(!r.confirm){this.setData({busy:false});return}try{if(selected)payload.selectedMarkdown=M.selectedForCloud(store.read(),selected,true);const out=await agent.callAgent('plan',payload);if(epoch!==this.epoch)return;const notes=(out.items||[]).filter(x=>goalKeys.includes(x.blockId)&&typeof x.reason==='string').map(x=>goals[goalKeys.indexOf(x.blockId)]+'：'+x.reason);if(!notes.length&&!out.advice)throw Error('未返回候选解释。');const choice=(out.items||[]).find(x=>goalKeys.includes(x.blockId)&&typeof x.reason==='string');this.aiPlan=choice?plans[goalKeys.indexOf(choice.blockId)]:null;this.setData({aiReady:!!this.aiPlan,aiNote:[...notes,out.advice].filter(Boolean).join('\n')})}catch(e){if(epoch===this.epoch)this.setData({aiNote:'AI 未给出建议：'+e.message+' 仍可使用本地预览。'})}finally{if(epoch===this.epoch)this.setData({busy:false})}},fail:()=>{if(epoch===this.epoch)this.setData({busy:false})}})}catch(e){fail(this,e)} }
})
