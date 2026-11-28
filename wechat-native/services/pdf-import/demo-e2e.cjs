// Adapts only the WeChat platform I/O. Runs the real selection/review page,
// client, local HTTP parser, store and schedule; no fabricated candidates.
const fs=require('node:fs'),assert=require('node:assert/strict')
const path=require('node:path'), file=path.join(__dirname,'demo-timetable.pdf')
const config=require('../../miniprogram/config');config.cloudEnv='local-test'
const store=require('../../miniprogram/core/store'),S=require('../../miniprogram/core/schedule')
let saved='', done, failed, cb
const finished=new Promise((ok,no)=>{done=ok;failed=no})
global.wx={getStorageInfoSync:()=>({keys:saved?[store.KEY]:[]}),getStorageSync:()=>saved,setStorageSync:(_,v)=>{saved=v},chooseMessageFile:o=>o.success({tempFiles:[{name:'demo.pdf',path:file,size:fs.statSync(file).size}]}),showModal:o=>o.success({confirm:true}),getFileSystemManager:()=>({stat:o=>o.success({stats:fs.statSync(o.path)}),readFile:o=>o.success({data:fs.readFileSync(o.filePath).toString('base64')})}),cloud:{async callContainer(o){try{const r=await fetch(process.argv[2]+o.path,{method:'POST',headers:{'X-WX-OPENID':'local-test','content-type':'application/json'},body:JSON.stringify(o.data)});o.success({statusCode:r.status,data:await r.json()})}catch(e){failed(e)}}}}
global.Page=p=>{cb=p};require('../../miniprogram/pages/pdf-import/index')
cb.setData=function(patch){for(const [k,v] of Object.entries(patch)){const m=/^rows\[(\d+)\]\.(\w+)$/.exec(k);if(m)this.data.rows[m[1]][m[2]]=v;else this.data[k]=v}if(this.data.error)failed(Error(this.data.error));if(this.data.rows.length===3)done()}
async function main(){store.update(s=>{s.settings.termStart='2026-09-07'});cb.choose();await finished
  assert.equal(store.read().courses.length,0);assert.ok(cb.data.rows.every(r=>!r.selected));const evt=(i,k,v)=>({currentTarget:{dataset:{i,k}},detail:{value:v}})
  cb.select(evt(0,'',true));cb.edit(evt(0,'location','Lab B'));assert.equal(cb.data.rows[0].selected,false)
  for(let i=0;i<3;i++)cb.select(evt(i,'',true));cb.save();const s=store.read();assert.equal(s.courses.length,3);assert.equal(S.occurrences(s,'2026-09-07')[0].location,'Lab B');assert.equal(S.occurrences(s,'2026-09-16')[0].name,'Studio');assert.equal(S.occurrences(s,'2026-09-09').length,0);assert.ok(!saved.includes('demo.pdf'));assert.ok(!saved.includes('source"'));console.log('PDF → HTTP parser → reviewed 3 rows → persisted courses → actual occurrences: PASS')
}
main().catch(e=>{console.error(e);process.exitCode=1})
