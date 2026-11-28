'use strict'

// Additive v1 field: optional state.learningProfileMarkdown. Missing means empty;
// never migrate by rewriting free text or by storing a model-specific projection.
const LIMIT = 12000 // UTF-16 units (same unit as textarea maxlength).
const FIELD = 'learningProfileMarkdown'
const DAY_NAMES = ['周一','周二','周三','周四','周五','周六','周日']
const PERIODS = ['每天','工作日','周末', ...DAY_NAMES]
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/
function checked(text) {
  if (typeof text !== 'string' || text.length > LIMIT || text.includes('\0')) throw Error('档案须为不超过 12000 字符且不含空字符的文本。')
  return text
}
function readMarkdown(state) {
  return !state || !Object.prototype.hasOwnProperty.call(state, FIELD) ? '' : checked(state[FIELD])
}
function days(period) {
  if (period === '每天') return [1,2,3,4,5,6,7]
  if (period === '工作日') return [1,2,3,4,5]
  if (period === '周末') return [6,7]
  const tokens = period.split('、'), result = tokens.map(t => DAY_NAMES.indexOf(t) + 1)
  return result.every(Boolean) && new Set(result).size === result.length ? result.sort((a,b)=>a-b) : null
}
function makeRule(kind, period, start, end) {
  if (!['prefer','avoid'].includes(kind) || typeof period !== 'string' || !days(period)) throw Error('请选择规则和日期。')
  if (!TIME.test(start) || !(TIME.test(end) || end === '24:00') || start >= end) throw Error('结束时间须晚于开始时间。跨午夜请拆成两条，文本中可填 24:00。')
  return `- ${kind === 'avoid' ? '禁止' : '偏好'}：${period} ${start}-${end}`
}
// Only complete top-level list entries outside fenced code are machine-readable.
// No renderer, template evaluator, external URLs, or natural-language inference.
function preview(text) {
  checked(text)
  const timeRules = [], invalidLines = []
  let fence = ''
  text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).forEach((line,i) => {
    if (fence) {
      const close = /^ {0,3}(`+|~+)[ \t]*$/.exec(line)
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = ''
      return
    }
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (open) { fence = open[1]; return }
    if (!/^-[ \t]+(?:偏好|禁止)[:：]/.test(line)) return
    const match = /^-[ \t]+(偏好|禁止)[:：][ \t]*([^ \t]+)[ \t]+(\d\d:\d\d)[ \t]*-[ \t]*(\d\d:\d\d)[ \t]*$/.exec(line)
    const weekdays = match && days(match[2])
    if (!weekdays || !TIME.test(match[3]) || !(TIME.test(match[4]) || match[4] === '24:00') || match[3] >= match[4]) {invalidLines.push(i+1); return}
    timeRules.push({kind:match[1] === '禁止' ? 'avoid' : 'prefer', weekdays, start:match[3], end:match[4]})
  })
  return {timeRules,invalidLines}
}
function appendLine(text, line) {
  return checked(checked(text) + (text && !/[\r\n]$/.test(text) ? '\n' : '') + line)
}
function snapshot(state) { return {timeRules:preview(readMarkdown(state)).timeRules} }
function selectedForCloud(state, excerpt, consent) {
  if (consent !== true) throw Error('发送档案片段需要本次单独授权。')
  if (typeof excerpt !== 'string' || !excerpt.trim() || excerpt.length > 2000 || !readMarkdown(state).includes(excerpt)) throw Error('请选择原文中连续的片段，最多 2000 字符。')
  return excerpt
}
module.exports = {LIMIT, FIELD, PERIODS, checked, readMarkdown, makeRule, appendLine, preview, snapshot, selectedForCloud}
