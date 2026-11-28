// Store only text with a verifiable page/line reference. Re-indexing is idempotent.
const review=require('./review');
function split(text,label){const chars=Array.from(text.trim());const out=[];for(let i=0;i<chars.length;i+=1200){out.push({page:label+(chars.length>1200?' · '+(1+i/1200):''),text:chars.slice(i,i+1200).join('')});}return out;}
function lines(text){const out=[];let first=0,buf='';const rows=text.split(/\r\n|\r|\n/);function flush(end){if(buf.trim())out.push(...split(buf,first===end?`第 ${first} 行`:`第 ${first}–${end} 行`));buf='';}
 rows.forEach((row,i)=>{if(buf&&(buf.length+row.length>1000||i+1-first>=8))flush(i);if(!buf)first=i+1;buf+=(buf?'\n':'')+row;});flush(rows.length);return out;}
function pages(data){if(!data||!Array.isArray(data.excerpts)||data.excerpts.length>100)throw Error('文档解析结果无效');const out=[];let total=0;for(const r of data.excerpts){if(!r||!Number.isSafeInteger(r.page)||r.page<1||typeof r.text!=='string'||(total+=r.text.length)>16000)throw Error('文档页码或文本超出范围');out.push(...split(r.text,`第 ${r.page} 页`));}return out;}
function commit(store,f,rows){let added=0;store.update(s=>{if(!review.source(s,f.id)||review.signature(review.source(s,f.id))!==review.signature(f))throw Error('原件已变化，请重新选择。');const seen=new Set(review.entries(s,f.id).map(e=>JSON.stringify([e.page,e.text])));for(const r of rows){const k=JSON.stringify([r.page,r.text]);if(!seen.has(k)){review.add(s,f.id,review.signature(f),r.page,r.text,store.id());added++;seen.add(k);}}});return added;}
module.exports={lines,pages,commit};
