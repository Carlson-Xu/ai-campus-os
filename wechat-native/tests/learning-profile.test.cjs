'use strict'
const test=require('node:test'), assert=require('node:assert/strict')
const p=require('../miniprogram/core/learning-profile')
const store=require('../miniprogram/core/store')
const md='\uFEFF# 自己的档案\r\n- 习惯：<script>完全不执行()</script>\r\n- 禁止：周一、周三 12:00-13:00\r\n- 偏好：周末 23:00-24:00\r\n'
test('原文可移植；只投影合法时间，不发送自由文本/指令',()=>{
  const state={[p.FIELD]:md}; assert.equal(p.readMarkdown(state),md)
  assert.deepEqual(p.snapshot(state),{timeRules:[{kind:'avoid',weekdays:[1,3],start:'12:00',end:'13:00'},{kind:'prefer',weekdays:[6,7],start:'23:00',end:'24:00'}]})
  assert.deepEqual(p.snapshot({}),{timeRules:[]}); assert.equal(p.readMarkdown({}),'')
  for(const bad of [null,undefined,5,{},'x'.repeat(12001),'a\0b'])assert.throws(()=>p.readMarkdown({[p.FIELD]:bad}))
  assert.equal(p.checked('中'.repeat(p.LIMIT)).length,p.LIMIT)
})
test('不推断自然语言或执行围栏示例；列出无效时间行号，工作日/重复日期检查',()=>{
  const lines=['午饭时不要学习','````md','- 禁止：每天 00:00-24:00','```','- 偏好：每天 20:00-22:00','````','- 禁止：每天 23:00-07:00','- 禁止：每天 24:00-25:00','- 偏好：周一、周一 08:00-09:00',p.makeRule('prefer','工作日','08:00','10:00')]; const out=p.preview(lines.join('\n'));assert.deepEqual(out.invalidLines,[7,8,9]);assert.deepEqual(out.timeRules,[{kind:'prefer',weekdays:[1,2,3,4,5],start:'08:00',end:'10:00'}]);assert.throws(()=>p.makeRule('avoid','每天','10:00','10:00'));assert.throws(()=>p.appendLine('x'.repeat(p.LIMIT),'hi'))
})
test('云端片段必须是本次明确同意的有限原文',()=>{
  const s={[p.FIELD]:md};for(const arg of [undefined,false,1,'true'])assert.throws(()=>p.selectedForCloud(s,'习惯',arg));for(const text of ['','   ','臆造','x'.repeat(2001)])assert.throws(()=>p.selectedForCloud(s,text,true));assert.equal(p.selectedForCloud(s,'自己的档案',true),'自己的档案')
})
function mount(t,initial={}) {
  let registered,raw,shared,copied,picked,sizes=0,removed
  t.after(()=>{delete global.Page; delete global.wx;delete require.cache[require.resolve('../miniprogram/pages/profile/index')]})
  global.Page=o=>{registered=o}; const fs={statSync(){return {size:sizes}},readFileSync(){return picked},writeFileSync(path,text,encoding){raw={path,text,encoding}},unlinkSync(path){removed=path}}
  let db={...store.initial(),...initial};if(!Object.prototype.hasOwnProperty.call(initial,p.FIELD))delete db[p.FIELD] // old v1 record
  global.wx={env:{USER_DATA_PATH:'/local'},getStorageSync(){return JSON.stringify(db)},setStorageSync(key,str){db=JSON.parse(str)},getFileSystemManager:()=>fs,chooseMessageFile(o){o.success({tempFiles:[{name:'export.md',path:'/picked'}]});o.complete()},shareFileMessage(o){shared=o;o.success();o.complete()},setClipboardData(o){copied=o.data;o.success()}}
  require('../miniprogram/pages/profile/index');const page={...registered,data:{...registered.data},setData(o){Object.assign(this.data,o)}};page.onShow()
  return {page,db:()=>db,change(text){db[p.FIELD]=text},pick(text,size){picked=text;sizes=size;page.choose()},out:()=>({raw,shared,copied,removed})}
}
test('文件预览和取消不覆盖；确认进草稿，保存再持久化，真正 .md 和剪贴板均无损',t=>{
 const h=mount(t), page=h.page;h.pick(md,300);assert.equal(page.data.pending,md);assert.equal(page.data.text,'');assert.equal(h.db()[p.FIELD],undefined);page.cancel();assert.equal(page.data.pending,null);h.pick(md,300);page.accept();assert.equal(page.data.text,md);assert.equal(h.db()[p.FIELD],undefined);page.save();assert.equal(h.db()[p.FIELD],md);page.exportFile();page.copy();const out=h.out();assert.match(out.raw.path,/\.md$/);assert.equal(out.raw.encoding,'utf8');assert.equal(out.shared.filePath,out.raw.path);assert.equal(out.removed,out.raw.path);assert.equal(out.raw.text,md);assert.equal(out.copied,md);h.pick('evil',p.LIMIT*4+1);assert.equal(page.data.pending,null);assert.equal(h.db()[p.FIELD],md)
})
test('竞争写入拒绝覆盖；日常输入换行不会偷偷添加禁止规则',t=>{
 const h=mount(t), page=h.page;page.setData({habit:'分组学习\n- 禁止：每天 00:00-24:00'});page.addHabit();page.addRule();assert.equal(p.preview(page.data.text).timeRules.length,1);assert.equal(p.preview(page.data.text).timeRules[0].kind,'prefer');h.change('新档案');page.save();assert.equal(h.db()[p.FIELD],'新档案');assert.match(page.data.message,/未覆盖/)
})
