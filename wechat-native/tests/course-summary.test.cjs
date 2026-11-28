const test = require('node:test')
const assert = require('node:assert/strict')
const store = require('../miniprogram/core/store')
const review = require('../miniprogram/core/review')
const summary = require('../miniprogram/core/course-summary')
const config = require('../miniprogram/config')
const schema = require('../cloudfunctions/campusAgent/schema')
const pagePath = require.resolve('../miniprogram/pages/course-detail')
const click = id => ({currentTarget:{dataset:{id}}})
const pick = value => ({detail:{value:String(value)}})

function fixture() {
  const c={id:'c1',name:'数据库',weekday:1,start:'08:00',end:'09:00',teacher:'王老师',location:'A区'}
  const f={id:'f1',courseId:'c1',name:'查询.pdf',path:'root/materials/f1.pdf',sourceLabel:'wechat'}
  const n=(id,extra={})=>({id,courseId:'c1',text:`${id} 对应的通知原文。`,candidates:[],...extra})
  const s={...store.initial(),courses:[c,{...c,id:'c2',weekday:2}],files:[f,
    {...f,id:'f2',courseId:'c2',path:'root/materials/f2.pdf',taskId:'t1'},
    {...f,id:'f3',path:'root/materials/f3.pdf',sourceLabel:''}],
    tasks:[{id:'t1',courseId:'c1',title:'复核',due:'',done:false,sourceId:'foreign'}],
    notices:[n('wechat',{sourceLabel:'wechat'}),n('course-material',{sourceLabel:'wechat',category:'material'}),
      n('manual'),n('screen',{sources:[{kind:'screenshot'}]}),n('demo',{channelId:'local-demo'}),n('foreign',{courseId:'c2'})]}
  review.add(s,f.id,review.signature(f),'第 5 页','索引是用于提升检索效率的数据结构。','excerpt')
  return s
}

test('archive uses rule ID, never conflates same-name classes and filters common source tags across types',()=>{
  const s=fixture(), a=summary.archive(s,'c1')
  assert.equal(a.sameName,true)
  assert.deepEqual(a.choices.map(i=>i.label),['全部来源','微信','粘贴录入','截图转录','本地演示源','本机资料'])
  assert.deepEqual(a.items.filter(i=>i.origin.id==='label:wechat').map(i=>[i.id,i.tab]),[['wechat','notice'],['course-material','file'],['f1','file']])
  assert.ok(!a.items.some(i=>['foreign','f2'].includes(i.id)))
})

test('four distinct uses call review with text and temporary IDs only; PDF without excerpts is excluded',()=>{
  const s=fixture(), modeIds=summary.MODES.map(m=>m.id), questions=new Set()
  assert.deepEqual(summary.MODES.map(m=>m.label),['通知要点','资料提纲','术语速览','原文导览'])
  for(const modeId of modeIds) {
    const snap=summary.scope(s,'c1','label:wechat',modeId), p=summary.payload(snap)
    questions.add(p.question)
    assert.doesNotThrow(()=>schema.input({mode:'review',payload:p}))
    assert.ok(p.sources.every(r=>Object.keys(r).join(',')==='id,text' && /^r\d+$/.test(r.id)))
    assert.ok(!JSON.stringify(p).match(/root\/materials|查询\.pdf|第 5 页|excerpt|course-material"/))
    const records=snap.rows.map(r=>r.recordId)
    if(modeId==='notices') assert.deepEqual(records,['wechat'])
    if(modeId==='outline' || modeId==='terms') assert.deepEqual(records,['course-material','f1'])
    if(modeId==='guide') assert.deepEqual(records,['wechat','course-material','f1'])
  }
  assert.equal(questions.size,4)
  assert.throws(()=>summary.scope(s,'c1','file','outline'),/已有带位置摘录/)
})

test('answer provenance must match the sent chunk and live record, location supplied locally',()=>{
  const s=fixture(), snap=summary.scope(s,'c1','label:wechat','guide')
  const notice=snap.rows.find(r=>r.recordId==='wechat'), file=snap.rows.find(r=>r.recordId==='f1')
  const result={items:[{sourceId:notice.id,quote:'对应的通知原文',answer:'通知有正式说明。'},
    {sourceId:file.id,quote:'提升检索效率',answer:'索引用于提高检索效率。'}]}
  const out=summary.answers(s,snap,result)
  assert.deepEqual(out.map(a=>[a.recordId,a.location,a.excerptId]),[['wechat','通知原文',undefined],['f1','第 5 页','excerpt']])
  assert.throws(()=>summary.answers(s,snap,{items:[{...result.items[1],sourceId:notice.id}]}),/引用与已发送原文不符/)
  assert.throws(()=>summary.answers(s,snap,{items:[{...result.items[1],answer:'见第 99 页'}]}),/本地引用位置/)
  s.excerpts[0].text+='已变化'
  assert.throws(()=>summary.answers(s,snap,result),/原摘录已变更/)
  s.excerpts[0].text=file.text;s.notices[0].text+='通知追加'
  assert.throws(()=>summary.answers(s,snap,result),/通知原文已变更/)
})

test('large notices send a bounded verbatim sample and preserve surrogate pairs',()=>{
  const s=fixture(), n=s.notices[0]
  n.text='甲'.repeat(3998)+'😀'+'乙'.repeat(7000)
  const snap=summary.scope(s,'c1','label:wechat','notices')
  assert.equal(snap.partial,true)
  assert.ok(snap.chars<=8000)
  assert.ok(snap.rows.every(r=>r.text.length<=4000))
  assert.ok(snap.rows[1].text.startsWith('😀'))
  const p=summary.payload(snap)
  assert.doesNotThrow(()=>schema.input({mode:'review',payload:p}))
})

function pageFor(t,s) {
  const previous={...config}, calls=[], opens=[], routes=[]
  config.enableAI=true; config.cloudEnv='test'
  let def
  global.Page=d=>{def=d}
  global.wx={getStorageSync:()=>JSON.stringify(s), env:{USER_DATA_PATH:'root'}, getFileSystemManager:()=>({accessSync(){}}),
    navigateTo:o=>routes.push(o.url), openDocument:o=>opens.push(o.filePath), showModal:o=>o.success({confirm:true}),
    cloud:{async callFunction(o){calls.push(o);const r=o.data.payload.sources[0];return {result:{data:{items:[{sourceId:r.id,quote:r.text.slice(0,3),answer:'已概括。'}]}}}}}}
  t.after(()=>{Object.assign(config,previous);delete global.Page;delete global.wx; delete require.cache[pagePath]})
  require(pagePath)
  const page={...def,data:{...def.data},setData(o){Object.assign(this.data,o)}}
  page.onLoad({id:'c1'});page.onShow()
  return {page,calls,opens,routes}
}

test('course page filters entries, opens offline evidence, and honors review consent',async t=>{
  const s=fixture(), {page,calls,opens,routes}=pageFor(t,s)
  page.chooseSource(pick(1));page.chooseType(click('file'))
  assert.deepEqual(page.data.entries.map(i=>i.id),['course-material','f1'])
  page.openFile(click('f1'));page.openExcerpts(click('f1'))
  assert.deepEqual(opens,['root/materials/f1.pdf'])
  assert.equal(page.data.citation.entries[0].page,'第 5 页')
  assert.equal(calls.length,0)
  const modal=wx.showModal;wx.showModal=o=>o.success({confirm:false})
  await page.generate();assert.equal(calls.length,0);assert.equal(page.data.busy,false)
  wx.showModal=modal
  await page.generate()
  assert.equal(calls[0].name,'campusAgent');assert.equal(calls[0].data.mode,'review')
  assert.equal(page.data.answers[0].recordId,'wechat')
  page.openCitation(click(page.data.answers[0].id));assert.deepEqual(routes,['/pages/inbox/index?noticeId=wechat'])
  page.chooseSource(pick(0)); assert.deepEqual(page.data.answers,[])
})

test('local UTF-8 text preview also works with cloud disabled',t=>{
  const s=fixture(), {page,calls}=pageFor(t,s), bytes=Buffer.from('课内纯文本资料')
  s.files[2].name='提纲.txt';s.files[2].path='root/materials/f3.txt'
  config.enableAI=false
  wx.getFileSystemManager=()=>({statSync:()=>({size:bytes.length}),readFileSync:()=>bytes})
  page.openFile(click('f3'))
  assert.equal(page.data.citation.entries[0].text,'课内纯文本资料')
  assert.equal(calls.length,0)
})

test('changing source or live evidence prevents stale sends or rendering',async t=>{
  const s=fixture(), {page,calls}=pageFor(t,s)
  let consent
  wx.showModal=o=>{consent=o.success}
  const first=page.generate();page.chooseSource(pick(1));consent({confirm:true});await first
  assert.equal(calls.length,0)
  const second=page.generate();s.notices[0].text+='已修改';consent({confirm:true});await second
  assert.equal(calls.length,0);assert.match(page.data.error,/通知原文已变更/)
  let resolveModel
  wx.cloud.callFunction=()=>new Promise(resolve=>{resolveModel=resolve})
  const third=page.generate();consent({confirm:true});await Promise.resolve()
  page.onHide();resolveModel({result:{data:{items:[]}}});await third
  assert.equal(page.data.summaryNote,'');assert.equal(page.data.busy,false)
})

test('switching course sections invalidates pending summary consent and late responses',async t=>{
  const {page,calls}=pageFor(t,fixture())
  page.chooseType(click('summary'))
  assert.equal(page.data.type,'summary')
  let consent
  wx.showModal=o=>{consent=o.success}
  const waiting=page.generate()
  page.chooseType(click('file'))
  consent({confirm:true});await waiting
  assert.equal(calls.length,0)
  assert.equal(page.data.busy,false)
  assert.ok(page.data.entries.every(row=>row.tab==='file'))

  page.chooseType(click('summary'))
  let resolveModel
  wx.cloud.callFunction=()=>new Promise(resolve=>{resolveModel=resolve})
  const running=page.generate()
  consent({confirm:true});await Promise.resolve()
  page.chooseType(click('notice'))
  resolveModel({result:{data:{items:[]}}});await running
  assert.equal(page.data.type,'notice')
  assert.deepEqual(page.data.answers,[])
  assert.equal(page.data.summaryNote,'')
  assert.equal(page.data.busy,false)
})
