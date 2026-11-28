const store = require('../../core/store')
const {conflictsForBlock:conflicts} = require('../../core/adaptive-plan')
const {validateTask} = require('../../core/notices')
const agent=require('../../core/agent-api')
const A=require('../../core/task-advice')
function resetAdvice(page){page.adviceEpoch=(page.adviceEpoch||0)+1;page.snapshot=null;page.setData({advice:null,analyzing:false,analysisNote:''})}
const priorities = ['low','normal','high'], labels = ['低','普通','高']
const blank = () => ({title:'', date:'', time:'', minutes:'', courseId:'', priority:'normal', notes:''})
const toast = title => wx.showToast({title, icon:'none'})
function removeTask(s,id) {
  const task = s.tasks.find(t => t.id === id)
  if (!task) throw Error('任务不存在')
  const removed = {task, blocks:s.blocks.filter(b => b.taskId === id), fileIds:s.files.filter(f => f.taskId === id).map(f => f.id)}
  s.tasks = s.tasks.filter(t => t.id !== id); s.blocks = s.blocks.filter(b => b.taskId !== id)
  s.files.forEach(f => { if (f.taskId === id) f.taskId = '' }); return removed
}
function restoreTask(s,r) {
  if (s.tasks.some(t => t.id === r.task.id)) throw Error('任务已存在')
  const task = Object.assign({}, r.task)
  if (task.courseId && !s.courses.some(c => c.id === task.courseId)) task.courseId = ''
  s.tasks.unshift(task); let skipped = 0
  r.blocks.forEach(b => { if (s.blocks.some(x => x.id === b.id) || conflicts(s,b).length) skipped++; else s.blocks.push(b) })
  s.files.forEach(f => { if (!f.taskId && r.fileIds.includes(f.id)) f.taskId = task.id }); return skipped
}
Page({
  data:{tasks:[], status:'open', filters:[{key:'open',name:'待完成'},{key:'done',name:'已完成'},{key:'all',name:'全部'}], courses:[], courseNames:[], filterCourse:'', filterName:'全部课程', form:blank(), editing:false, editId:'', priorityLabels:labels, priorityLabel:'普通', courseName:'不绑定课程', error:'', canUndo:false},
  onShow(){ this.refresh() },
  onHide(){ resetAdvice(this) },
  refresh(){ resetAdvice(this);this.setData({agentEnabled:agent.isEnabled()});try { const s = store.read(), {status,filterCourse} = this.data, course = id => (s.courses.find(c => c.id === id) || {}).name
    const selectedCourse = course(filterCourse) ? filterCourse : ''
    const tasks = s.tasks.filter(t => (status === 'all' || !!t.done === (status === 'done')) && (!selectedCourse || t.courseId === selectedCourse)).map(t => Object.assign({},t,{courseName:course(t.courseId)||'未绑课程',priorityName:labels[priorities.indexOf(t.priority)]||'普通',dueText:(t.due || '').replace('T',' ')})).sort((a,b) => Number(a.done)-Number(b.done) || (a.due || '9999').localeCompare(b.due || '9999'))
    const names = s.courses.map(c=>c.name); this.setData({tasks,filterCourse:selectedCourse,filterName:course(selectedCourse)||'全部课程',courses:s.courses,courseNames:['不绑定课程',...names],filterNames:['全部课程',...names],error:''})
  } catch(e){ this.setData({error:e.message}) } },
  setStatus(e){ this.setData({status:e.currentTarget.dataset.key}); this.refresh() },
  filter(e){ const i=Number(e.detail.value); this.setData({filterCourse:i?this.data.courses[i-1].id:'',filterName:this.data.filterNames[i]}); this.refresh() },
  analyze(e){resetAdvice(this);try{const t=store.read().tasks.find(x=>x.id===e.currentTarget.dataset.id && !x.done);if(!t)throw Error('任务不存在或已完成');this.snapshot=t;this.showAdvice(A.localAdvice(t))}catch(err){this.setData({error:err.message})}},
  showAdvice(advice){this.setData({advice:Object.assign({},advice,{id:this.snapshot.id,priorityLabel:A.levels[advice.priority]}),error:''})},
  cloudAnalyze(){const task=this.snapshot,epoch=this.adviceEpoch;if(!task||this.data.analyzing)return;wx.showModal({title:'发送本条任务给云端模型？',content:'仅发送任务标题、备注摘要、截止时间、优先级和估时。模型建议仅供核对，不会自动修改。',success:async r=>{if(!r.confirm||epoch!==this.adviceEpoch||this.data.analyzing)return;this.setData({analyzing:true,analysisNote:''});try{const a=A.cloudAdvice(await agent.callAgent('classify',A.payload(task)));if(epoch===this.adviceEpoch)this.showAdvice(a)}catch(err){if(epoch===this.adviceEpoch)this.setData({analysisNote:'云端无可用结果：'+err.message+'。仍可查看本地规则。'})}finally{if(epoch===this.adviceEpoch)this.setData({analyzing:false})}}})},
  cancelAdvice(){resetAdvice(this)},
  applyAdvice(){try{if(!this.snapshot||!this.data.advice)return;store.update(s=>A.apply(s,this.snapshot,this.data.advice));this.refresh();toast('建议已应用')}catch(err){resetAdvice(this);this.setData({error:err.message})}},
  open(e){ resetAdvice(this);try {const id=e.currentTarget.dataset.id || '', t=id?store.read().tasks.find(x=>x.id===id):{}, f=Object.assign(blank(),t); if(!t) throw Error('任务不存在'); const dt=(f.due||'').split('T'); f.date=dt[0]; f.time=dt[1]||''; this.setData({editing:true,editId:id,form:f,error:'',priorityLabel:labels[priorities.indexOf(f.priority)]||'普通',courseName:(this.data.courses.find(c=>c.id===f.courseId)||{}).name||'不绑定课程'})}catch(e){this.setData({error:e.message})} },
  close(){this.setData({editing:false,error:''})},
  field(e){this.setData({['form.'+e.currentTarget.dataset.key]:e.detail.value})},
  clearDue(){this.setData({'form.date':'','form.time':''})},
  course(e){const i=Number(e.detail.value); this.setData({'form.courseId':i?this.data.courses[i-1].id:'',courseName:this.data.courseNames[i]})},
  priority(e){const i=Number(e.detail.value); this.setData({'form.priority':priorities[i],priorityLabel:labels[i]})},
  save(){try{const f=this.data.form,id=this.data.editId; if (!!f.date !== !!f.time) throw Error('请选择完整日期与时间，或清除截止时间'); const fields=validateTask(Object.assign({},f,{due:f.date?f.date+'T'+f.time:''})); store.update(s=>{if(fields.courseId && !s.courses.some(c=>c.id===fields.courseId)) throw Error('课程不存在，请重新选择'); if(id){const t=s.tasks.find(x=>x.id===id); if(!t) throw Error('任务不存在'); Object.assign(t,fields)}else s.tasks.unshift(Object.assign({id:store.id(),sourceId:'',done:false},fields))});this.close();this.refresh();toast('任务已保存')}catch(e){this.setData({error:e.message})}},
  toggle(e){try{store.update(s=>{const t=s.tasks.find(x=>x.id===e.currentTarget.dataset.id);if(!t)throw Error('任务不存在');t.done=!t.done});this.refresh()}catch(e){this.setData({error:e.message})}},
  remove(e){const id=e.currentTarget.dataset.id; wx.showModal({title:'删除任务？',content:'关联计划块也会移除，文件保留。可在本页撤销最近一次删除。',success:r=>{if(!r.confirm)return;try{let saved;store.update(s=>{saved=removeTask(s,id)});this.removed=saved;this.setData({canUndo:true});this.refresh()}catch(e){this.setData({error:e.message})}}})},
  undo(){if(!this.removed)return;try{let skipped;store.update(s=>{skipped=restoreTask(s,this.removed)});this.removed=null;this.setData({canUndo:false});this.refresh();if(skipped)wx.showModal({title:'任务已恢复',content:`${skipped} 个原计划时段冲突或已无效，未恢复。请到计划页重新安排。`,showCancel:false})}catch(e){this.setData({error:e.message})}},
  source(e){try{const n=store.read().notices.find(x=>x.id===e.currentTarget.dataset.id);wx.showModal({title:'来源通知 · 原文',content:n?n.text:'来源通知已不可用',showCancel:false})}catch(e){this.setData({error:e.message})}}
})
