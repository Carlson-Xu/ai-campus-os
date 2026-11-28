const store = require('../../core/store')
const S = require('../../core/schedule')
const weekdays = ['周一','周二','周三','周四','周五','周六','周日'], parities = ['每周','单周','双周'], keys = ['all','odd','even']
function fresh(s, date) { return {id:'',name:'',teacher:'',location:'',weekday:S.weekday(date),start:'08:00',end:'09:40',from:1,to:s.settings.weeks,parity:'all'} }
function detail(c) { return Object.assign({},c,{rule: weekdays[c.weekday-1]+' · '+parities[keys.indexOf(c.parity)]+' · 第 '+c.from+'–'+c.to+' 周'}) }
Page({
  data:{date:'', weekdays,parities, dayNames:['一','二','三','四','五','六','日'],dayList:[],actual:[],rules:[],changes:[],editing:false,changing:false,error:''},
  onShow() { this.refresh(this.data.date || S.localDate(new Date())) },
  refresh(date) { try {
    const s = store.read(), week = S.weekOf(s,date), monday = S.shift(date,1-S.weekday(date))
    const dayList = weekdays.map((_,i) => {const d=S.shift(monday,i);return {date:d,num:Number(d.slice(8)),selected:d===date}})
    const periods=s.settings.periods||[];this.setData({cfg:{weeks:s.settings.weeks,sleepStart:s.settings.sleepStart,sleepEnd:s.settings.sleepEnd,periods},periodChoices:periods.map((p,i)=>'第 '+(i+1)+' 节 · '+p.start+'–'+p.end),date, termStart:s.settings.termStart,weeks:s.settings.weeks, week,dayList, actual:S.occurrences(s,date).map(c=>Object.assign({},c,{key:c.id+'@'+c.sourceDate})),rules:s.courses.map(detail), changes:(s.courseExceptions || []).map(x=>{const c=s.courses.find(v=>v.id===x.courseId);return Object.assign({},x,{name:c?c.name:'已移除的课程'})}),error:''})
  } catch(e){ this.setData({error:e.message}) } },
  write(fn){ try{ store.update(fn);this.refresh(this.data.date);return true }catch(e){this.setData({error:e.message});return false} },
  selectDate(e){this.setData({changing:false});this.refresh(e.detail.value || e.currentTarget.dataset.date)},
  step(e){this.setData({changing:false});this.refresh(S.shift(this.data.date,Number(e.currentTarget.dataset.n)))},
  term(e){const d=e.detail.value;if(S.weekday(d)!==1){this.setData({error:'请选学期第一周的周一。'});return} this.write(s=>{s.settings.termStart=d;for(const c of s.courses){const clash=S.courseConflict(s,c.id);if(clash)throw Error('学期配置后存在冲突，请先调整课程或安排：'+clash)}})},
  detail(e){wx.navigateTo({url:'/pages/course-detail/index?id='+encodeURIComponent(e.currentTarget.dataset.id)})},
  toggleCfg(){this.refresh(this.data.date);this.setData({configuring:!this.data.configuring})},
  cfgInput(e){this.setData({['cfg.'+e.currentTarget.dataset.key]:e.detail.value})},
  periodTime(e){const {i,key}=e.currentTarget.dataset;this.setData({['cfg.periods['+i+'].'+key]:e.detail.value})},
  addPeriod(){const rows=this.data.cfg.periods;if(rows.length>=24)return;const last=rows.length?S.minute(rows[rows.length-1].end):480;const clock=n=>('0'+Math.floor(n/60)).slice(-2)+':'+('0'+n%60).slice(-2);this.setData({'cfg.periods':rows.concat({start:clock(last),end:clock(Math.min(1439,last+45))})})},
  popPeriod(){this.setData({'cfg.periods':this.data.cfg.periods.slice(0,-1)})},
  saveCfg(){const f=this.data.cfg,w=Number(f.weeks);if(this.write(s=>{if(!Number.isInteger(w)||w<1||w>60)throw Error('学期周数应为 1–60 的整数。');if(s.courses.some(c=>c.to>w))throw Error('已有课程超出新周数，请先调整课程结束周。');if(f.sleepStart===f.sleepEnd)throw Error('入睡和起床时间不可相同。');S.validatePeriods(f.periods);Object.assign(s.settings,{weeks:w,sleepStart:f.sleepStart,sleepEnd:f.sleepEnd,periods:f.periods})}))this.setData({configuring:false})},
  choosePeriod(e){const key=e.currentTarget.dataset.key,p=store.read().settings.periods[Number(e.detail.value)];if(p)this.setData({['form.'+key]:p[key]})},
  editCourse(e){const s=store.read(),id=e.currentTarget.dataset.id,c=id?s.courses.find(v=>v.id===id):fresh(s,this.data.date);if(!c)return;this.setData({form:c,editing:true,changing:false,parityIndex:keys.indexOf(c.parity),error:''})},
  input(e){ this.setData({['form.'+e.currentTarget.dataset.key]:e.detail.value}) },
  dow(e){this.setData({'form.weekday':Number(e.detail.value)+1})},
  parity(e){this.setData({'form.parity':keys[e.detail.value],parityIndex:Number(e.detail.value)})},
  close(){this.setData({editing:false,changing:false,error:''})},
  save(){ const f=this.data.form,c=Object.assign({},f,{id:f.id || store.id(),name:f.name.trim(),teacher:f.teacher.trim(),location:f.location.trim(),from:Number(f.from),to:Number(f.to)})
    if(this.write(s=>{if(!c.name)throw Error('请填写课程名称。');if(!(S.minute(c.start)<S.minute(c.end)))throw Error('下课时间须晚于上课时间。');if(!Number.isInteger(c.from)||!Number.isInteger(c.to)||c.from<1||c.to<c.from||c.to>s.settings.weeks)throw Error('请输入学期内有效的起止周。');if(f.id){const i=s.courses.findIndex(v=>v.id===f.id);if(i<0)throw Error('该课程已被删除。');s.courses[i]=c}else s.courses.push(c);const clash=S.courseConflict(s,c.id);if(clash)throw Error('课程冲突：'+clash)}))this.close()
  },
  remove(e){const id=e.currentTarget.dataset.id;wx.showModal({title:'删除课程规则？',content:'调停课记录将一并删除，关联任务与资料保留。',success:r=>{if(r.confirm&&this.write(s=>{s.courses=s.courses.filter(c=>c.id!==id);s.courseExceptions=(s.courseExceptions||[]).filter(x=>x.courseId!==id);for(const list of [s.tasks,s.files,s.excerpts,...(s.notices||[]).map(n=>n.candidates)])for(const item of list||[])if(item.courseId===id)item.courseId=''}))this.close()}})},
  change(e){ const c=this.data.actual.find(v=>v.key===e.currentTarget.dataset.key);if(!c)return;this.setData({changing:true,editing:false,target:c,move:{toDate:c.date,start:c.start,end:c.end},error:''}) },
  moveInput(e){this.setData({['move.'+e.currentTarget.dataset.key]:e.detail.value})},
  saveChange(e){const c=this.data.target,f=this.data.move,cancel=e.currentTarget.dataset.mode==='cancel';if(this.write(s=>{
    if(!S.occurrences(s,c.date).some(v=>v.id===c.id && v.sourceDate===c.sourceDate))throw Error('课程已变更，请重新选择。');
    if(!cancel&&!(S.minute(f.start)<S.minute(f.end)))throw Error('结束时间须晚于开始时间。');
    const x={id:store.id(),courseId:c.id,fromDate:c.sourceDate,toDate:cancel?'':f.toDate,start:cancel?c.start:f.start,end:cancel?c.end:f.end};s.courseExceptions=(s.courseExceptions||[]).filter(v=>v.courseId!==c.id || v.fromDate!==c.sourceDate);s.courseExceptions.push(x);if(!cancel){const clash=S.courseConflict(s,c.id,f.toDate);if(clash)throw Error('调课冲突：'+clash)}
  }))this.close()},
  restore(e){const id=e.currentTarget.dataset.id;this.write(s=>{const x=(s.courseExceptions||[]).find(v=>v.id===id);if(!x)return;s.courseExceptions=s.courseExceptions.filter(v=>v.id!==id);const clash=S.courseConflict(s,x.courseId,x.fromDate);if(clash)throw Error('恢复后存在冲突：'+clash)})}
})
