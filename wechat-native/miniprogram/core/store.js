// One envelope per WeChat account / mini-program. Read afresh for every command.
const KEY = 'campus.native.v1';
const lists = ['courses','courseExceptions','tasks','notices','blocks','files','excerpts','reminders','flexWindows'];
const own = (row,key) => Object.prototype.hasOwnProperty.call(row,key);
// Only absent additive collections have defaults. Never repair null, malformed or future data.
function migrate(s) {
  if (s && s.version===1) for (const key of ['reminders','flexWindows']) if (!own(s,key)) s={...s,[key]:[]};
  return s;
}
function validateProfile(text) {
  if (typeof text!=='string' || text.length>12000 || text.includes('\0')) throw Error('学习档案必须是 12000 字以内且不含空字符的 Markdown 文本。');
}
function calendarDate(value) {
  if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const stamp=Date.parse(value+'T00:00:00Z');return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0,10)===value;
}
function interval(row) {
  return calendarDate(row.date) && [row.start,row.end].every(v=>typeof v==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)) && row.start<row.end;
}
function identifier(v) {return typeof v==='string' && !!v.trim() && v.length<=200;}
function validateAdaptive(s) {
  if (own(s,'learningProfileMarkdown')) validateProfile(s.learningProfileMarkdown);
  // Never drop an unfamiliar constraint while exporting a grant: doing so could widen it.
  const grantFields=['id','courseId','sourceDate','date','start','end'];
  for (const w of s.flexWindows) if (Object.keys(w).some(k=>!grantFields.includes(k)) || !identifier(w.id) || !identifier(w.courseId) || !calendarDate(w.sourceDate) || !interval(w)) throw Error('课内自习授权的字段、课次、日期或时段无效。');
  for (const t of s.tasks) if (own(t,'selfStudy') && typeof t.selfStudy!=='boolean') throw Error('课内自习资格须为布尔值。');
  // Legacy/manual blocks have no markers: never infer movability from kind alone.
  for (const b of s.blocks) {
    if ((own(b,'engine') && (b.engine!=='adaptive-v1' || !['study','urgent'].includes(b.kind) || !interval(b))) ||
        (own(b,'movable') && typeof b.movable!=='boolean') || (b.movable===true && b.kind!=='study')) throw Error('生成安排或可移动标记无效。');
    if (['courseId','sourceDate','courseName','room'].some(k=>own(b,k)) && !(b.kind==='study' && identifier(b.courseId) && calendarDate(b.sourceDate) && typeof b.courseName==='string' && typeof b.room==='string')) throw Error('课内安排来源不完整。');
  }
}
function validateReminder(r) {
  const text = (v,max) => typeof v==='string' && !!v.trim() && v.length<=max;
  const date = typeof r.date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && new Date(r.date+'T00:00:00Z');
  const validDate = date && Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===r.date;
  const validTime = r.time==='' || (typeof r.time==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time));
  if (!text(r.title,120) || !validDate || !validTime || !['pending','done','cancelled'].includes(r.status) ||
      !text(r.page,40) || !text(r.quote,400) || !['fileId','sourceKey','excerptId'].every(k=>typeof r[k]==='string') ||
      typeof r.createdAt!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(r.createdAt) || !Number.isFinite(Date.parse(r.createdAt))) throw Error('复习提醒格式不正确');
}
function initial() {
  return {version:1,settings:{termStart:'',weeks:20,sleepStart:'23:00',sleepEnd:'07:00',reminders:true},courses:[],courseExceptions:[],tasks:[],notices:[],blocks:[],files:[],excerpts:[],reminders:[],flexWindows:[]};
}
function id() {return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}-${Math.random().toString(36).slice(2,8)}`;}
function validate(s) {
  if (!s || s.version!==1 || !s.settings || typeof s.settings!=='object' || Array.isArray(s.settings)) throw Error('数据版本或设置不兼容');
  for (const k of lists) {
    if(!Array.isArray(s[k])) throw Error(`数据缺少列表：${k}`);
    const ids=new Set(); for(const r of s[k]) {if (!r || typeof r.id!=='string' || !r.id || ids.has(r.id)) throw Error(`记录缺少标识或标识重复：${k}`); ids.add(r.id);}
  }
  validateAdaptive(s);
  const set=s.settings;
  if(typeof set.termStart!=='string'||!Number.isInteger(set.weeks)||set.weeks<1||set.weeks>60||![set.sleepStart,set.sleepEnd].every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) throw Error('学期或睡眠设置无效');
  for(const t of s.tasks) if(typeof t.title!=='string'||typeof t.done!=='boolean'||typeof t.due!=='string') throw Error('任务记录格式不正确');
  for(const c of s.courses) if(typeof c.name!=='string'||!Number.isInteger(c.weekday)||c.weekday<1||c.weekday>7||typeof c.start!=='string'||typeof c.end!=='string') throw Error('上课记录格式不正确');
  for(const n of s.notices) if(typeof n.text!=='string'||!Array.isArray(n.candidates)) throw Error('通知记录格式不正确');
  for(const f of s.files) if(typeof f.name!=='string'||typeof f.path!=='string') throw Error('附件索引格式不正确');
  for (const reminder of s.reminders) validateReminder(reminder);
  return s;
}
function raw(){return wx.getStorageSync(KEY);}
function read(){const r=raw(); if(r===''||r===undefined){if(wx.getStorageInfoSync().keys.includes(KEY))throw Error('本地数据为空或已损坏，已停止写入。'); return initial();}try{return validate(migrate(JSON.parse(r)));}catch(e){throw Error('本地记录无法读取，已停止写入。请到设置导出原始记录。'+e.message);}}
function replace(s){s=validate(migrate(s)); const encoded=JSON.stringify(s); try{wx.setStorageSync(KEY,encoded);}catch(e){throw Error('保存失败，原记录未更改。请检查设备空间后重试。');} return s;}
function update(fn){const s=read();fn(s);return replace(s);}
function reset(){wx.removeStorageSync(KEY);return initial();}
module.exports={KEY,initial,id,migrate,validateReminder,validateProfile,validate,raw,read,replace,update,reset};
