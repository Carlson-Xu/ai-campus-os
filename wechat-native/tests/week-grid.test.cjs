const test = require('node:test')
const assert = require('node:assert/strict')
const {buildWeekGrid,courseTone} = require('../miniprogram/core/week-grid')
const store = require('../miniprogram/core/store')
const path = require.resolve('../miniprogram/pages/courses/index')

const lesson = (id, extra={}) => ({id,name:'课 '+id,weekday:1,parity:'all',from:1,to:4,start:'08:20',end:'10:10',teacher:'王老师',location:'理科楼 203',...extra})
function fixture(courses=[], courseExceptions=[], settings={}) {
  const s = store.initial()
  return {...s, courses, courseExceptions, settings:{...s.settings,termStart:'2027-03-01',weeks:4,...settings}}
}
function ids(grid){return grid.days.map(d=>d.lessons.map(c=>c.id))}

test('week spans Monday–Sunday across month boundaries, with independent today and selected day',()=>{
  const grid = buildWeekGrid(fixture([],[],{termStart:'2027-03-29'}),'2027-04-03','2027-04-02')
  assert.equal(grid.startDate,'2027-03-29');assert.equal(grid.endDate,'2027-04-04')
  assert.deepEqual(grid.days.map(d=>d.label),['周一','周二','周三','周四','周五','周六','周日'])
  assert.deepEqual(grid.days.map(d=>d.day),[29,30,31,1,2,3,4])
  assert.equal(grid.days.find(d=>d.isToday).date,'2027-04-02')
  assert.equal(grid.days.find(d=>d.selected).date,'2027-04-03')
  assert.deepEqual(grid.days.filter(d=>d.weekend).map(d=>d.label),['周六','周日'])
  assert.equal(grid.week,1);assert.equal(grid.count,0)
  const unset=buildWeekGrid(store.initial(),'2027-03-01')
  assert.equal(unset.week,0);assert.equal(unset.days.length,7);assert.ok(unset.labels.length)
})

test('uses actual week parity, week bounds and destination dates, even across academic weeks',()=>{
  const s = fixture([lesson('odd',{parity:'odd'}),lesson('even',{parity:'even'}),lesson('weekend',{weekday:7}),lesson('bounded',{weekday:5,from:2,to:2})], [
    {courseId:'odd',fromDate:'2027-03-01',toDate:'2027-03-09',start:'06:10',end:'07:00'},
    {courseId:'weekend',fromDate:'2027-03-07',toDate:''},
    {courseId:'even',fromDate:'2027-03-01',toDate:'2027-03-03',start:'10:00',end:'11:00'}, // the source never happened
    {courseId:'even',fromDate:'2027-03-22',toDate:'2027-03-31',start:'22:55',end:'23:59'}
  ])
  const w1=buildWeekGrid(s,'2027-03-01'),w2=buildWeekGrid(s,'2027-03-08'),w3=buildWeekGrid(s,'2027-03-15'),out=buildWeekGrid(s,'2027-03-29')
  assert.deepEqual(ids(w1),[[],[],[],[],[],[],[]])
  assert.deepEqual(ids(w2),[['even'],['odd'],[],[],['bounded'],[],['weekend']])
  assert.deepEqual(ids(w3),[['odd'],[],[],[],[],[],['weekend']])
  assert.equal(w2.week,2);assert.equal(w2.count,4)
  const shifted=w2.days[1].lessons[0], cell=w2.days[1].cells[0]
  assert.equal(shifted.sourceDate,'2027-03-01');assert.equal(shifted.date,'2027-03-09');assert.ok(shifted.moved)
  assert.equal(cell.key,'odd@2027-03-01');assert.equal(cell.time,'06:10–07:00');assert.match(cell.label,/调课/)
  assert.equal(w2.labels[0].label,'06:00');assert.equal(cell.tone,w3.days[0].cells[0].tone)
  assert.equal(out.week,0);assert.deepEqual(ids(out),[[],[],['even'],[],[],[],[]])
  assert.ok(out.days[2].cells[0].top+out.days[2].cells[0].height<out.height)
})

test('clock geometry preserves minute offsets and durations, overlap is selectable, custom periods are labeled',()=>{
  const courses=[lesson('long',{start:'08:10',end:'09:10'}),lesson('overlap',{start:'09:00',end:'09:30'}),lesson('after',{start:'09:30',end:'09:31'}),lesson('next',{start:'09:31',end:'10:30'}),lesson('match',{weekday:2,start:'08:10',end:'09:30'})]
  const grid=buildWeekGrid(fixture(courses,[],{periods:[{start:'08:05',end:'08:50'},{start:'09:05',end:'09:50'}]}),'2027-03-02')
  assert.deepEqual(grid.labels.map(p=>[p.label,p.time]),[['第1节','08:05'],['第2节','09:05']])
  const [group,after,next]=grid.days[0].cells,[match]=grid.days[1].cells
  assert.equal(group.count,2);assert.equal(grid.days[0].lessons.length,4);assert.equal(group.top,match.top);assert.equal(group.height,match.height)
  assert.equal(group.time,'08:10–09:30');assert.match(group.label,/2 个重叠课次/)
  assert.ok(group.top+group.height<=after.top);assert.ok(after.top+after.height<=next.top);assert.ok(after.height>0)
  assert.ok(after.compact);assert.equal(after.showMeta,false);assert.equal(next.count,1)
  assert.equal(courseTone('long'),courseTone('long'));assert.ok(new Set(courses.map(c=>courseTone(c.id))).size>1)
})

const event = (dataset={},value) => ({currentTarget:{dataset},detail:{value}})
function mount(t,s) {
  let data = JSON.stringify(s), definition
  const urls=[],scrolls=[]
  global.Page=d=>{definition=d}
  global.wx={getStorageSync:()=>data,setStorageSync:(k,v)=>{data=v},navigateTo:o=>urls.push(o.url),pageScrollTo:o=>scrolls.push(o.selector),showModal:o=>o.success({confirm:true})}
  t.after(()=>{delete global.Page;delete global.wx;delete require.cache[path]})
  require(path)
  return {page:{...definition,data:{...definition.data},setData(patch,after){
    for(const [key,value] of Object.entries(patch)) {
      const parts=key.replace(/\[(\d+)\]/g,'.$1').split('.'),last=parts.pop()
      parts.reduce((o,k)=>o[k],this.data)[last]=value
    }
    if(after)after()
  }},urls,scrolls}
}

test('courses opens week by default, routes course IDs, and reveals full days for overlaps',t=>{
  const {page,urls,scrolls}=mount(t,fixture([lesson('id&1'),lesson('second'),lesson('single',{weekday:2})]))
  page.onShow();assert.equal(page.data.view,'week')
  page.selectDate(event({},'2027-03-02'))
  assert.equal(page.data.grid.days.length,7)
  const [single]=page.data.grid.days[1].cells
  page.openCell(event({...single,date:'2027-03-02'}))
  const [overlap]=page.data.grid.days[0].cells
  page.openCell(event({...overlap,date:'2027-03-01'}))
  assert.ok(page.data.dayOpen);assert.equal(page.data.actual.length,2);assert.equal(scrolls.at(-1),'#day-detail')
  page.switchView(event({view:'folders'}));page.detail(event({id:'id&1'}))
  assert.deepEqual(urls,['/pages/course-detail/index?id=single','/pages/course-detail/index?id=id%261'])
  page.switchView(event({view:'week'}));page.step(event({n:-7}));assert.equal(page.data.grid.startDate,'2027-02-22')
  page.firstWeek();assert.equal(page.data.grid.startDate,'2027-03-01')
})

test('management can edit, move, cancel and restore a real occurrence, then add and delete a course',t=>{
  const {page}=mount(t,fixture([lesson('managed',{parity:'odd'})]))
  page.selectDate(event({},'2027-03-01'));page.switchView(event({view:'manage'}))
  page.editCourse(event({id:'managed'}));page.input(event({key:'name'},'新名称'));page.save()
  assert.equal(page.data.rules[0].name,'新名称')
  page.change(event({key:'managed@2027-03-01'}));page.moveInput(event({key:'toDate'},'2027-03-09'));page.saveChange(event())
  assert.equal(page.data.grid.count,0);assert.equal(page.data.changes[0].toDate,'2027-03-09')
  page.selectDate(event({},'2027-03-09'));assert.equal(page.data.actual[0].sourceDate,'2027-03-01')
  page.change(event({key:'managed@2027-03-01'}));page.saveChange(event({mode:'cancel'}))
  assert.equal(page.data.actual.length,0);assert.equal(page.data.changes[0].toDate,'')
  page.restore(event({id:page.data.changes[0].id}));assert.equal(page.data.changes.length,0)
  page.selectDate(event({},'2027-03-01'));assert.equal(page.data.actual[0].id,'managed')
  page.selectDate(event({},'2027-03-02'));page.editCourse(event());page.input(event({key:'name'},'新增'));page.save()
  const added=page.data.actual[0];assert.equal(added.name,'新增')
  page.remove(event({id:added.id}));assert.equal(page.data.rules.length,1);assert.equal(page.data.actual.length,0)
})
