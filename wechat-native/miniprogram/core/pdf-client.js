'use strict'
const config = require('../config')
const LIMIT = 64*1024
function extractPdf(path, mode='courses') {
  return new Promise((resolve,reject)=>{
    const fail = message=>reject(Error(message))
    if (!['courses','excerpts'].includes(mode)) return fail('未知解析模式。')
    if (!config.cloudEnv || !wx.cloud || !wx.cloud.callContainer) return fail('PDF 服务未配置：请部署 campus-pdf 云托管并配置云环境。')
    const fs=wx.getFileSystemManager()
    fs.stat({path, success:({stats})=>{
      if (!stats.size || stats.size>LIMIT) return fail('只能解析 64 KiB 以内的非空 PDF。')
      fs.readFile({filePath:path, encoding:'base64', length:stats.size, success:({data})=>{
        wx.cloud.callContainer({config:{env:config.cloudEnv},path:'/'+mode,method:'POST',header:{'X-WX-SERVICE':config.pdfService||'campus-pdf','content-type':'application/json'},data:{pdf:data},
          success:r=>{const body=r.data;if(r.statusCode!==200 || !body || !Array.isArray(body[mode==='courses'?'candidates':'excerpts']))return fail(body && body.error || 'PDF 服务不可用，请检查部署后重试。');resolve(body)},
          fail:()=>fail('无法连接 PDF 服务，请检查网络或云托管配置。')})
      },fail:()=>fail('读取 PDF 失败，请重新选择。')})
    },fail:()=>fail('文件已失效，请重新选择。')})
  })
}
module.exports={extractPdf,LIMIT}
