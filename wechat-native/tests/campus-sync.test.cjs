'use strict'
const {test} = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const store = require('../miniprogram/core/store'), client = require('../miniprogram/pages/sync/snapshot')
const {makeService,databaseRepo,MAX_BYTES} = require('../cloudfunctions/campusSync/service')
function backend() {
  const rows = new Map()
  const collection = {async add({data}){if(rows.has(data._id))throw Error('duplicate');rows.set(data._id,data)},where(filter){
    const query={field(){return this},limit(){return this},async get(){return {data:rows.has(filter._id)?[rows.get(filter._id)]:[]}},async update({data}){
      const old=rows.get(filter._id), ok=old && Object.keys(filter).every(k=>old[k]===filter[k]); if(ok)rows.set(filter._id,{...old,...data});return {stats:{updated:ok?1:0}}
    }};return query
  }}
  const repo=databaseRepo({collection(name){assert.equal(name,'campus_snapshots');return collection}})
  return openid=>makeService(repo,()=>({OPENID:openid}))
}
const empty = {ok:true,version:0,exists:false}, state=store.initial(), text=client.encode(state)
test('first write, cross-account isolation, concurrent stale update and delete/recreate ABA',async()=>{
 const api=backend(), a=api('a'), b=api('b'), up={action:'upload',version:0,snapshot:text}
 assert.deepEqual(await a({action:'status'}),empty)
 const raced=await Promise.all([a(up),a(up)]);assert.equal(raced.filter(r=>r.ok).length,1);assert.equal(raced.find(r=>!r.ok).code,'CONFLICT')
 assert.deepEqual(await b({action:'status'}),empty);assert.equal((await b({action:'download',version:1})).code,'CONFLICT');assert.equal((await b({action:'delete',version:1})).code,'CONFLICT')
 assert.deepEqual(JSON.parse((await a({action:'download',version:1})).snapshot),JSON.parse(text))
 assert.equal((await a({action:'delete',version:1})).version,2);assert.equal((await a({action:'download',version:2})).code,'EMPTY');assert.equal((await a(up)).code,'CONFLICT');assert.equal((await a({...up,version:2})).version,3);assert.equal((await a({action:'delete',version:1})).code,'CONFLICT');assert.equal((await b(up)).version,1)
})
test('reject identities, unknown fields, bad schema, versions and excess UTF-8 bytes',async()=>{
 const api=backend(), a=api('a'), up={action:'upload',version:0,snapshot:text}
 assert.equal((await api('')({action:'status'})).code,'AUTH')
 for(const req of [{action:'status',owner:'b'},{...up,openid:'b'},{action:'list'},null,{action:'__proto__'},{action:'download',version:-1},{...up,version:'0'},{...up,version:0.5},{action:'delete',version:0,where:{}}])assert.equal((await a(req)).code,'ARGUMENT')
 const p=JSON.parse(text)
 for(const bad of [{...p,path:'x'},{...p,settings:{...p.settings,path:'x'}},{...p,sources:[{id:'x',name:'secret'}],excerpts:[{id:'e',source:'x',page:'1',text:'content'}]},{...p,notices:[{id:'n',text:'note',createdAt:'',method:'',candidates:[],sources:[{id:'s',kind:'screenshot',name:'s',size:2}]}]}])assert.equal((await a({...up,snapshot:JSON.stringify(bad)})).code,'SNAPSHOT')
 assert.equal((await a({...up,snapshot:'汉'.repeat(Math.ceil(MAX_BYTES/3))})).code,'SIZE');assert.deepEqual(await a({action:'status'}),empty)
})
test('client uses backup projection, excludes sensitive assets and retains local materials on restore',()=>{
 const local=store.initial();local.files=[{id:'x',name:'secret.pdf',path:'wxfile://usr/private',taskId:'task',courseId:''}];local.excerpts=[{id:'e',fileId:'x',text:'SECRET'}];local.notices=[{id:'n',text:'exam',createdAt:'',method:'manual',candidates:[],sources:[{id:'img',name:'shot.jpg',path:'wxfile://tmp/a'}]}]
 const wire=client.encode(local);assert.doesNotMatch(wire,/SECRET|wxfile|secret\.pdf|shot\.jpg/);assert.deepEqual(client.restore(wire,local).excerpts,local.excerpts);assert.equal(client.restore(wire,local).files[0].taskId,'');local.notices[0].text='wxfile://tmp/a';assert.throws(()=>client.encode(local),/路径/)
})
test('page is manual only; cancel restore/delete never changes either side',async()=>{
 const calls=[], writes=[];let def,allow=false
 global.getApp=()=>({globalData:{aiEnabled:allow}});global.Page=p=>{def=p}
 global.wx={cloud:{async callFunction({data}){calls.push(data.action);return {result:{ok:true,version:1,exists:true,snapshot:text}}}},showModal(o){o.success({confirm:false})},getStorageSync(){return JSON.stringify(state)},setStorageSync(k,v){writes.push(v)}}
 try {
   require('../miniprogram/pages/sync/index');const page={...def,data:{...def.data},setData(p){Object.assign(this.data,p)}};page.onShow();await page.refresh();assert.deepEqual(calls,[]);assert.equal(page.data.ready,false)
   allow=true;page.onShow();assert.deepEqual(calls,[]);await page.refresh();await page.restore();await page.remove();await page.upload();assert.deepEqual(calls,['status','download']);assert.deepEqual(writes,[])
 } finally {delete global.wx;delete global.getApp;delete global.Page}
})
test('self-contained deployable protocol matches local implementation',()=>{
 for(const [source,copy] of [['core/backup','backup'],['core/store','store'],['pages/sync/policy','policy']]) {
   const read=p=>fs.readFileSync(path.join(__dirname,'..',p+'.js'),'utf8').replace(/\r\n/g,'\n');assert.equal(read('miniprogram/'+source),read('cloudfunctions/campusSync/protocol/'+copy))
 }
})
