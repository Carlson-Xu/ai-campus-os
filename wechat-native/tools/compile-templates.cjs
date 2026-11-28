// Optional build check; the compiler stays outside the application's dependencies.
const fs = require('node:fs')
const path = require('node:path')
const {spawnSync} = require('node:child_process')
const {createHash} = require('node:crypto')

const compiler = process.argv[2]
if (!compiler) {
  console.error('Usage: node tools/compile-templates.cjs <miniprogram-compiler package directory>')
  process.exit(1)
}
const root = path.resolve(__dirname, '../miniprogram')
const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'))
const platform = {win32:'windows', darwin:'mac', linux:'linux'}[process.platform]
if (!platform) throw Error('Unsupported compiler platform')
for (const page of app.pages) {
  const config = JSON.parse(fs.readFileSync(path.join(root, page+'.json'), 'utf8'))
  if (Object.keys(config.usingComponents || {}).length) throw Error('Custom components require extending this compiler input list')
}
const wxml = app.pages.map(page => page+'.wxml')
const wxss = [...app.pages.map(page => page+'.wxss'), 'app.wxss']
for (const [name, options, inputs] of [
  ['wcc', ['-d', '-cc', '0'], wxml],
  ['wcsc', ['-db', '-pc', String(app.pages.length)], wxss],
]) {
  for (const input of inputs) fs.accessSync(path.join(root, input))
  const exe = path.resolve(compiler, 'bin', platform, name+(platform==='windows'?'.exe':''))
  const result = spawnSync(exe, [...options, ...inputs], {cwd:root, maxBuffer:16*1024*1024})
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(name+' failed: '+result.stderr.toString())
  const output = result.stdout.toString()
  const missing = inputs.filter(input => !output.includes(input))
  if (missing.length) throw Error(name+' output missing input markers: '+missing.join(', '))
  console.log(`${name}: passed; inputs=${inputs.length}; bytes=${result.stdout.length}; sha256=${createHash('sha256').update(result.stdout).digest('hex')}`)
  if (result.stderr.length) console.log(result.stderr.toString())
}
