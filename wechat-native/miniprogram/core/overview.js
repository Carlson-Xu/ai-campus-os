const {occurrences}=require('./schedule');
const {pendingCount}=require('./notices');
const {homeReminders}=require('./reminders');
function pad(x){return String(x).padStart(2,'0');}
function today(d){return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;}
function overview(s,now=new Date()){
 const day=today(now),time=pad(now.getHours())+':'+pad(now.getMinutes()),stamp=day+'T'+time;
 const active=(a,b)=>time<a?'未开始':time>=b?'已结束':'进行中';
 const courses=occurrences(s,day).map(c=>({...c,status:active(c.start,c.end)}));
 const ranked={high:0,normal:1,low:2};
 const tasks=s.tasks.filter(t=>!t.done).sort((a,b)=>(a.due||'~').localeCompare(b.due||'~') || (ranked[a.priority]??1)-(ranked[b.priority]??1)).slice(0,5).map(t=>({...t,deadline:t.due?t.due.replace('T',' '):'未设截止',overdue:!!t.due&&t.due<stamp,soon:!!t.due&&t.due>=stamp&&t.due.slice(0,10)===day}));
 const blocks=s.blocks.filter(b=>b.date===day).sort((a,b)=>a.start.localeCompare(b.start)).map(b=>({...b,status:active(b.start,b.end)}));
 const r=homeReminders(s,now);const reminders=[...r.overdue,...r.today].slice(0,5);
 const order={course:0,plan:1,deadline:2};
 const timeline=[
   ...courses.map(c=>({key:`course:${c.id}:${c.sourceDate}`,time:c.start,end:c.end,title:c.name,meta:c.location||'地点待定',label:c.moved?'调课':'课程',tone:'course',courseId:c.id,status:c.status})),
   ...blocks.map(b=>({key:`block:${b.id}`,time:b.start,end:b.end,title:b.title,meta:b.courseId?`${b.courseName||''} ${b.room||''}`.trim():'',label:b.courseId?'课内自习':({urgent:'急事',study:'学习',fixed:'固定安排',lab:'实验',exam:'考试'}[b.kind]||'计划'),tone:'plan',status:b.status})),
   ...s.tasks.filter(t=>!t.done&&t.due&&t.due.startsWith(day+'T')).map(t=>({key:`deadline:${t.id}`,time:t.due.slice(11),title:t.title,label:'截止',tone:'deadline',status:t.due<stamp?'已逾期':''}))
 ].sort((a,b)=>a.time.localeCompare(b.time)||order[a.tone]-order[b.tone]||a.key.localeCompare(b.key));
 return {day,timeline,openCount:s.tasks.filter(t=>!t.done).length,reminders,dateLabel:`${now.getMonth()+1}月${now.getDate()}日 · 星期${'日一二三四五六'[now.getDay()]}`,courses,tasks,blocks,pending:pendingCount(s),hasTerm:!!s.settings.termStart,notify:s.settings.reminders!==false};
}
module.exports={overview,today};
