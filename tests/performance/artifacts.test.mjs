import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { parse } = require('@babel/parser')
const postcss = require('postcss')
const dist = fileURLToPath(new URL('../../dist/ssr/', import.meta.url))

test('initial CSS switches page titles, spacing and drawer at the header breakpoint and includes the placeholder', () => {
  const dir = path.join(dist, 'client/assets')
  const files = readdirSync(dir)
  const entry = files.find(name => /^index\..*\.css$/.test(name))
  const css = readFileSync(path.join(dir, entry), 'utf8')
  assert.ok(readFileSync(path.join(dist, 'render-template.js'), 'utf8').includes(entry))
  assert.equal(files.some(name => /^TradePlaceholder\..*\.css$/.test(name)), false)
  const tree = postcss.parse(css)
  function valueAt(selector, property, width) {
    let result
    tree.walkRules(rule => {
      if (rule.selector !== selector) return
      for (let parent = rule.parent; parent; parent = parent.parent) {
        if (parent.type !== 'atrule' || parent.name !== 'media') continue
        for (const match of parent.params.matchAll(/(min|max)-width:\s*(\d+)px/g)) {
          if (match[1] === 'min' ? width < +match[2] : width > +match[2]) return
        }
      }
      rule.walkDecls(property, declaration => { result = declaration.value })
    })
    return result
  }
  for (const width of [320, 390, 599, 600, 1024, 1100, 1101, 1350, 1920]) {
    assert.equal(valueAt('.trade-page-container', 'padding-left', width), width > 1100 ? '300px' : '0')
    assert.equal(valueAt('.mobile-page-title', 'display', width), width > 1100 ? 'none' : undefined)
    assert.equal(valueAt('.item-summary-fallback', 'display', width), width > 1100 ? 'block' : 'none')
    assert.equal(valueAt('.top-space', 'height', width), width > 1100 ? '30px' : undefined)
    assert.equal(valueAt('.tradurs-header .header-wide', 'display', width), width > 1100 ? 'flex' : 'none')
    assert.equal(valueAt('.q-header.tradurs-header', 'min-height', width), '66px')
    assert.equal(valueAt('.trade-placeholder .placeholder-card', 'height', width), width < 600 ? '170px' : '220px')
  }
})

test('initial CSS keeps mobile form controls at a readable focus size', () => {
  const directory = path.join(dist, 'client/assets')
  const entry = readdirSync(directory).find(name => /^index\..*\.css$/.test(name))
  const tree = postcss.parse(readFileSync(path.join(directory, entry), 'utf8'))
  const declarations = []

  tree.walkRules(rule => {
    const selectors = rule.selectors.map(selector => selector.replace(/["']/g, ''))
    if (!selectors.includes('input:not([type=hidden])')) return
    rule.walkDecls('font-size', declaration => declarations.push({
      selectors,
      media: rule.parent.name === 'media' ? rule.parent.params.replace(/\s/g, '') : '',
      value: declaration.value.replace(/\s/g, '')
    }))
  })

  assert.equal(declarations.length, 1)
  const [{ selectors, media, value }] = declarations
  assert.equal(media, '(max-width:599px),(any-pointer:coarse)')
  assert.equal(value, 'max(16px,1em)')
  for (const selector of ['textarea:not([hidden])', 'select:not([hidden])',
    '[contenteditable=]', '[contenteditable=true]', '[contenteditable=plaintext-only]']) {
    assert.ok(selectors.includes(selector), selector)
  }
})

test('home static imports exclude the editor, analysis, filter and OCR engine chunks', () => {
  const dir = path.join(dist, 'client/assets')
  const entry = readdirSync(dir).find(name => /^IndexPage\..*\.js$/.test(name))
  assert.ok(entry, 'build SSR before running performance tests')
  const visited = new Set()
  const components = new Set()
  function visit(name) {
    if (visited.has(name)) return
    visited.add(name)
    const sourceText = readFileSync(path.join(dir, name), 'utf8')
    // Shared chunks can be named after any of their Vue components.
    for (const match of sourceText.matchAll(/\b__name\s*:\s*['"`](\w+)['"`]/g)) components.add(match[1])
    const nodes = parse(sourceText, { sourceType: 'module' }).program.body
    for (const node of nodes) {
      const source = node.source?.value
      if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type) &&
          source?.startsWith('./') && source.endsWith('.js')) visit(source.slice(2))
    }
  }
  visit(entry)
  assert.deepEqual([...visited].filter(name => /^(D4Item\.|D4Analysis\.|D4Filter\.|paddle\.|cropper\.)/.test(name)), [])
  assert.ok(components.has('D4ItemDisplay'))
  for (const name of ['D4Item', 'D4Analysis', 'D4Filter']) assert.ok(!components.has(name), name)
})

test('deployable output includes the viewport, public guide and missing-manifest handler', () => {
  const template = readFileSync(path.join(dist, 'render-template.js'), 'utf8')
  assert.doesNotMatch(template, /user-scalable=no|maximum-scale=1/)
  assert.match(template, /preconnect/)
  assert.match(readFileSync(path.join(dist, 'client/llms.txt'), 'utf8'), /^# Tradurs/m)
  const server = readFileSync(path.join(dist, 'index.js'), 'utf8')
  assert.match(server, /ai-catalog\.json/)
  assert.ok(existsSync(path.join(dist, 'server/server-entry.js')))
})

test('production package manifest carries the root ws security override', () => {
  // The container runs `npm install` on dist/ssr/package.json, so root overrides
  // do not apply unless quasar.config.js copies them into the manifest.
  const root = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))
  const manifest = JSON.parse(readFileSync(path.join(dist, 'package.json'), 'utf8'))
  assert.ok(manifest.dependencies['socket.io-client'])
  assert.deepEqual(manifest.overrides, { 'engine.io-client': root.overrides['engine.io-client'] })
})
