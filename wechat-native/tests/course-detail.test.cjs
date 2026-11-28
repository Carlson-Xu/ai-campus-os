const test = require('node:test')
const assert = require('node:assert/strict')
const store = require('../miniprogram/core/store')
const path = require.resolve('../miniprogram/pages/course-detail/index')
const click = id => ({currentTarget:{dataset:{id}}})

function fixture(t) {
  const course = {id:'c1', name:'高数', weekday:4, start:'08:00', end:'09:40', from:2, to:12, parity:'even', location:'A301', teacher:'陈老师'}
  const task = {id:'t1', title:'练习', done:false, due:'2027-03-10T12:00', courseId:'c1', sourceId:'source&1'}
  const s = {...store.initial(), courses:[course,{...course,id:'c2'}], tasks:[task,{...task,id:'t2',courseId:'c2',sourceId:'foreign'}],
    courseExceptions:[{id:'x',courseId:'c1',fromDate:'2027-03-11',toDate:''},{id:'y',courseId:'c2',fromDate:'2027-03-11',toDate:''}],
    files:[['f1','c1',''],['f2','','t1'],['f3','c2','t2']].map(([id,courseId,taskId])=>({id,courseId,taskId,name:'讲义.pdf',path:`root/materials/${id}.pdf`})),
    notices:[{id:'source&1'}, {id:'candidate',candidates:[{taskId:'t1'}]}, {id:'direct',candidates:[{courseId:'c1'}]}, {id:'foreign',candidates:[{taskId:'t2'}]}].map(n => ({text:'课程通知',candidates:[],...n}))}
  const opened=[], urls=[]
  let def
  global.Page = d => {def=d}
  global.wx = {getStorageSync:()=>JSON.stringify(s),navigateTo:o=>urls.push(o.url),env:{USER_DATA_PATH:'root'},getFileSystemManager:()=>({accessSync(){}}),openDocument:o=>opened.push(o.filePath)}
  t.after(()=>{delete global.Page;delete global.wx;delete require.cache[path]})
  require(path)
  const page = {...def, data:{...def.data},setData(o){Object.assign(this.data,o)}}
  return {s,page,opened,urls}
}
test('course ID, not course name, selects rule, exceptions, tasks, files and original notices', t=>{
  const {page,urls}=fixture(t);page.onLoad({id:'c1'});page.onShow()
  const d=page.data
  assert.equal(d.course.rule,'双周 · 第 2–12 周');assert.match(d.course.time,/周四 08:00–09:40/)
  assert.deepEqual(d.changes.map(x=>x.detail),['停课']);assert.deepEqual(d.tasks.map(x=>x.id),['t1'])
  assert.deepEqual(d.files.map(x=>x.id),['f1','f2']);assert.deepEqual(d.notices.map(x=>x.id),['source&1','candidate','direct'])
  page.openNotice(click('source&1'));page.openNotice(click('foreign'));assert.deepEqual(urls,['/pages/inbox/index?noticeId=source%261'])
})
test('opening uses latest task ownership and private file preview policy',t=>{
  const {s,page,opened}=fixture(t);page.onLoad({id:'c1'});page.onShow()
  page.openFile(click('f2')); assert.deepEqual(opened,['root/materials/f2.pdf'])
  s.tasks[0].courseId='c2';page.openFile(click('f2'));assert.match(page.data.error,/不再关联/)
  s.files[0].path='root/private.pdf';page.openFile(click('f1'));assert.match(page.data.error,/验证/)
  assert.equal(opened.length,1)
})
test('a missing route ID or deleted course does not show stale related data',t=>{
  const {s,page}=fixture(t);page.onLoad({});page.onShow();assert.equal(page.data.course,null)
  page.onLoad({id:'c1'});page.onShow();assert.equal(page.data.files.length,2)
  s.courses=[];page.onShow();assert.match(page.data.error,/找不到/);assert.equal(page.data.course,null);assert.deepEqual(page.data.files,[]);assert.deepEqual(page.data.notices,[])
})
