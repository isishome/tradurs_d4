import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { build } from 'esbuild'
import { createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createI18n } from 'vue-i18n'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'

const require = createRequire(import.meta.url)
const { quasarHtml, patchSource, patches } = require('../../scripts/quasar-html.cjs')
const root = fileURLToPath(new URL('../../', import.meta.url))
const plugin = quasarHtml()
plugin.configResolved({ define: { 'import.meta.env.QUASAR_SERVER': 'true' } })
plugin.buildStart()
const quasarFixture = `export {
  Quasar, QItem, QIcon, QInput, QBtn, QExpansionItem, QSelect, QFile, useQuasar, QMenu, QPopupProxy
} from 'quasar';`
await build({
  stdin: {
    contents: `${quasarFixture}
      export { default as D4Btn } from './src/components/UI/D4Btn.vue'
      export { default as D4Tooltip } from './src/components/UI/D4Tooltip.vue'`,
    resolveDir: root
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  external: ['vue', 'vue-i18n', 'vue-router'],
  outfile: path.join(root, 'tests/performance/.generated/html.mjs'),
  define: {
    __QUASAR_VERSION__: '"2.36.0"', __QUASAR_SSR__: 'true',
    __QUASAR_SSR_SERVER__: 'true', __QUASAR_SSR_CLIENT__: 'false',
    __QUASAR_SSR_PWA__: 'false', 'process.env.NODE_ENV': '"production"'
  },
  plugins: [{ name: 'quasar-html', setup(builder) {
    builder.onLoad({ filter: /\.vue$/ }, ({ path: filename }) => {
      const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
      const { content } = compileScript(descriptor, { id: path.basename(filename), inlineTemplate: true })
      return { contents: content, loader: 'ts' }
    })
    builder.onLoad({ filter: /quasar[\\/]src[\\/].*\.js$/ }, args => {
      const code = readFileSync(args.path, 'utf8')
      return { contents: plugin.transform(code, args.path)?.code || code, loader: 'js' }
    })
    builder.onResolve({ filter: /^quasar$/ }, () => ({ path: 'quasar-imports', namespace: 'fixture' }))
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
      contents: plugin.transform(quasarFixture, 'fixture.js').code,
      resolveDir: root
    }))
  } }]
})
const { Quasar, QItem, QIcon, QInput, QBtn, QExpansionItem, QSelect, QFile, D4Btn, D4Tooltip } = await import('./.generated/html.mjs')

async function render(component, props, slots, inspect) {
  const context = { req: { headers: {} } }
  const app = createSSRApp({ render: () => h(component, props, slots) })
  // Closed Quasar portals expose their configuration only on the component.
  if (inspect) app.mixin({ created() { inspect(this.$options.name, this.$props, this.$attrs) } })
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: {} }] })
  app.use(router)
  if (component === D4Btn) app.use(createI18n({ legacy: false, locale: 'ko' }))
  await router.push('/')
  app.use(Quasar, {}, context)
  return renderToString(app, context)
}

test('D4 buttons name the native control and disable pending or unavailable actions', async () => {
  for (const label of ['아이템 등록', 'Previous page', 'Next page']) {
    const html = await render(D4Btn, { round: true, 'aria-label': label })
    assert.ok(html.match(/<button\b[^>]*>/)?.[0].includes(`aria-label="${label}"`))
    assert.doesNotMatch(html, /<button[^>]* disabled/)
  }
  for (const state of ['disable', 'loading', 'progress']) {
    const html = await render(D4Btn, { label: '적용', [state]: true })
    assert.match(html, /<button[^>]*aria-label="적용"[^>]* disabled/)
    assert.equal(html.includes('aria-busy="true"'), state !== 'disable')
  }
})

test('help, price and user popups have one named button outside the decorative icon', async () => {
  for (const props of [{ icon: 'img:/images/icons/help.svg' }, {}, { keep: true }]) {
    const html = await render(D4Tooltip, { ...props, buttonLabel: '도움말' }, {
      default: () => 'Hidden until opened',
      ...(props.keep ? { trigger: () => h(QIcon, { name: 'info' }) } : {})
    })
    assert.match(html, /^<button\b[^>]*aria-label="도움말"/)
    assert.equal(html.match(/<button\b/g)?.length, 1)
    assert.doesNotMatch(html, /Hidden until opened|<button[^>]*aria-hidden="true"/)
  }
})

test('Tab leaves the help trigger outlined without opening the tooltip', async () => {
  const components = new Map()
  const html = await render(D4Tooltip, { icon: 'help', buttonLabel: 'Help' }, {}, (name, props) => {
    components.set(name, props)
  })
  assert.match(html, /<button[^>]*class="[^"]*\bhint-trigger\b/)
  assert.equal(components.get('QTooltip').noParentEvent, true)

  // Quasar adds .no-outline { outline: 0 !important } to every QBtn.
  const filename = path.join(root, 'src/components/UI/D4Tooltip.vue')
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
  const { code } = compileStyle({
    filename, id: 'data-v-test', scoped: true, source: descriptor.styles[0].content
  })
  assert.match(code, /\.hint-trigger\[data-v-test\]:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--q-primary\)\s*!important/)
})

test('long help uses a focusable hover popup that accepts pointer input', async () => {
  const components = new Map()
  await render(D4Tooltip, { icon: 'help', buttonLabel: 'Attributes', keep: true }, {}, (name, props, attrs) => {
    components.set(name, { props, attrs })
  })
  assert.equal(components.has('QTooltip'), false)
  const { props, attrs } = components.get('QMenu')
  assert.equal(props.hover, true)
  assert.equal(props.noFocus, false)
  assert.equal(attrs.role, 'dialog')
  assert.equal(attrs['aria-label'], 'Attributes')
})

test('Quasar links and expansion keep parent keyboard focus without nested tabindex', async () => {
  for (const props of [{ href: 'https://example.com', target: '_blank' }, { to: '/' }, { clickable: true }]) {
    const html = await render(QItem, props, { default: () => 'Link' })
    assert.match(html, /tabindex="0"/)
    assert.match(html, /class="q-focus-helper" aria-hidden="true"/)
    assert.doesNotMatch(html, /q-focus-helper[^>]*tabindex/)
    if (props.href || props.to) assert.match(html, /^<a\b[^>]*href=/)
    else assert.match(html, /role="button"/)
  }
  const expanded = await render(QExpansionItem, { label: 'Knowledge', expandIcon: 'img:/images/icons/dropdown.svg' })
  assert.doesNotMatch(expanded, /q-focus-helper[^>]*tabindex/)
  assert.match(expanded, /<img[^>]* alt(?:="")?>/)
})

test('decorative Quasar image icons have empty alt', async () => {
  assert.match(await render(QIcon, { name: 'img:/images/icons/close.svg' }), /<img src="\/images\/icons\/close.svg" alt(?:="")?>/)
})

test('input and clear button are not nested in a label; native control retains accessible name and disabled state', async () => {
  for (const disable of [false, true]) {
    const html = await render(QInput, { for: 'search', label: 'Item name', modelValue: '검', disable }, {
      append: () => h(QBtn, { 'aria-label': 'Clear', disable })
    })
    assert.match(html, /^<div\b/)
    assert.doesNotMatch(html, /<label|<div[^>]*\bfor=/)
    assert.match(html, /<input[^>]*aria-label="Item name"[^>]*id="search"/)
    assert.match(html, /<button[^>]*aria-label="Clear"/)
    assert.equal(/<input[^>]* disabled/.test(html), disable)
  }
})

test('Quasar form controls expose native focus targets covered by the global mobile CSS', async () => {
  const cases = [
    [QInput, { type: 'number', inputClass: 'text-caption' }, /<input\b[^>]*class="[^"]*text-caption[^"]*"[^>]*type="number"/],
    [QInput, { type: 'textarea' }, /<textarea\b/],
    [QSelect, { modelValue: null, options: ['Rune'], useInput: true }, /<input\b[^>]*type="search"/],
    [QSelect, { modelValue: null, options: ['Rune'] }, /<input\b[^>]*class="q-select__focus-target"[^>]*readonly/],
    [QFile, { accept: 'image/*' }, /<input\b[^>]*type="file"/]
  ]
  for (const [component, props, target] of cases) {
    assert.match(await render(component, props), target)
  }
})

test('dependency drift fails rather than silently dropping a fix', () => {
  assert.throws(() => patchSource('changed upstream', 'components/item/QItem.js'), /Review Quasar HTML fix/)
})

test('development versioned module IDs receive the same HTML fixes as SSR', () => {
  const client = quasarHtml()
  client.configResolved({ define: { 'import.meta.env.QUASAR_SERVER': 'false' } })
  client.buildStart()
  for (const file of Object.keys(patches)) {
    const id = require.resolve(`quasar/src/${file}`)
    const source = readFileSync(id, 'utf8')
    const expected = plugin.transform(source, id)?.code
    for (const suffix of ['?v=1d7be18c', '?v=1d7be18c&t=123', '?import', '#fragment']) {
      assert.equal(client.transform(source, id + suffix)?.code, expected, file + suffix)
    }
  }
  client.generateBundle()
})
