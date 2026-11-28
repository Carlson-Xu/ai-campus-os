// Structural checks only: no wx APIs, page lifecycles or renderer are emulated.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const {createRequire} = require('node:module')
const base = path.resolve(__dirname, '..')
const read = p => fs.readFileSync(p, 'utf8')
const root = path.resolve(base, JSON.parse(read(path.join(base, 'project.config.json'))).miniprogramRoot)
const app = JSON.parse(read(path.join(root, 'app.json')))

test('registered routes and tab icons exist', () => {
  assert.equal(new Set(app.pages).size, app.pages.length)
  for (const tab of app.tabBar.list) {
    assert.ok(app.pages.includes(tab.pagePath), tab.pagePath)
    for (const icon of [tab.iconPath, tab.selectedIconPath]) assert.ok(fs.statSync(path.join(root, icon)).size > 0, icon)
  }
})

for (const page of app.pages) test(`${page}: files and literal WXML event handlers`, () => {
  const entry = path.join(root, page)
  JSON.parse(read(entry + '.json'))
  assert.ok(fs.statSync(entry + '.wxss').isFile())
  const markup = read(entry + '.wxml').replace(/<!--[\s\S]*?-->/g, '')
  const js = entry + '.js'
  let registration
  vm.runInNewContext(read(js), { require: createRequire(js), Page: def => { registration = def } }, {filename: js})
  assert.ok(registration, 'missing Page() registration')
  const events = /\s(?:capture-)?(?:mut-bind|bind|catch):?[\w-]+\s*=\s*(['"])(.*?)\1/g
  for (const [, , handler] of markup.matchAll(events)) {
    if (!handler || handler.includes('{{')) continue // Dynamic bindings need runtime verification.
    assert.equal(typeof registration[handler], 'function', `missing handler: ${handler}`)
  }
})
