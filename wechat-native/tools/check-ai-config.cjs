'use strict';
// Offline operator-side preflight. Never reads WeChat storage or contacts a provider.
const {settings}=require('../cloudfunctions/campusAgent/gateway-runtime');
function check(env,client,project){
 const checks=[];const add=(label,ok,hint)=>checks.push({label,ok:!!ok,hint});
 add('微信 AppID',project.appid&&project.appid!=='touristappid'&&project.appid===env.CAMPUS_AI_APPID,'在微信开发者工具设真实 AppID，服务端 CAMPUS_AI_APPID 必须相同。');
 add('客户端默认云环境',typeof client.cloudEnv==='string'&&client.cloudEnv.trim()&&client.enableAI===true,'此脚本只读 config.js 默认值；设备上的实际配置请在“设置 → AI 连接与自检”检查。');
 add('服务端开关',env.CAMPUS_AI_ENABLED==='1','将对应云函数的 CAMPUS_AI_ENABLED 设为 1。');
 for(const [label,mode] of [['文本模型配置','plan'],['视觉模型配置','ocr']]){let ok=false;try{const cfg=settings(env,mode);ok=!!cfg.model&&!!cfg.key&&!/^(填|替换|replace|your[-_]|<|sk-example)/i.test(cfg.key)&&!new URL(cfg.endpoint).hostname.endsWith('.invalid');}catch(_){}add(label,ok,'检查对应供应商的 HTTPS Base URL、Key、模型名及服务端开关。');}
 return checks;
}
if(require.main===module){const result=check(process.env,require('../miniprogram/config'),require('../project.config.json'));for(const c of result)console.log(`${c.ok?'[OK]':'[待配置]'} ${c.label}${c.ok?'':'：'+c.hint}`);console.log('仅检查本地默认配置和当前进程变量；不读取设备设置，不会显示密钥、发请求、部署函数或验证账户余额/模型能力。');process.exitCode=result.every(x=>x.ok)?0:1;}
module.exports={check};
