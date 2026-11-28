'use strict'
const fs = require('node:fs')
const path = require('node:path')
// Server release pin. No file path, role or prompt version is accepted from a request.
const version = 'v1'
const names = ['common','ocr','classify','plan','plan-horizon','review','remind','habit']
const prompts = Object.fromEntries(names.map(name=>[name,fs.readFileSync(path.join(__dirname,'prompts',version,name+'.txt'),'utf8').trim()]))
function systemPrompt(mode, extendedPlan) {
  return [prompts.common, prompts[mode], extendedPlan && prompts['plan-horizon']].filter(Boolean).join('\n')
}
module.exports = {systemPrompt,version}
