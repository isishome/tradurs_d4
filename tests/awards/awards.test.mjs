import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import { createPinia } from 'pinia'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import { parse, compileScript } from 'vue/compiler-sfc'
import {
  Quasar, QSpinner, QCard, QCardSection, QChip, QAvatar, QSkeleton, QSeparator,
  QItem, QItemSection, QItemLabel, QList, QImg
} from 'quasar'

// Compile the real page and card, without a browser or server.
await build({
  stdin: {
    contents: `
      export { default as Page } from './src/pages/AwardsPage.vue'
      export * from './src/stores/awards-store'
      export { useItemStore } from './src/stores/item-store'
      export { messages, numberFormats } from './src/i18n'
      export { LocalStorage, Notify } from 'quasar'
      export { default as bootApi } from './src/boot/axios'
      export { default as bootI18n } from './src/boot/i18n'
      export { useAccountStore } from './src/stores/account-store'
    `,
    resolveDir: process.cwd()
  },
  alias: Object.fromEntries(['src', 'stores', 'components'].map(key =>
    [key, process.cwd() + '/src' + (key === 'src' ? '' : '/' + key)])),
  bundle: true, platform: 'node', format: 'esm', outfile: 'tests/awards/.generated/awards.mjs',
  external: ['vue', 'vue-router', 'pinia', 'vue-i18n', 'axios'],
  define: { 'import.meta.env.QUASAR_SERVER': 'false', 'import.meta.env.VITE_APP_BACKEND': '""' },
  plugins: [{
    name: 'offline-awards',
    setup(b) {
      b.onResolve({ filter: /\/ocr\/paddle$/ }, args => ({ path: args.path, external: true }))
      b.onLoad({ filter: /\.vue$/ }, ({ path }) => ({
        contents: compileScript(parse(readFileSync(path, 'utf8'), { filename: path }).descriptor, {
          id: path, inlineTemplate: true, templateOptions: { ssr: true }
        }).content, loader: 'ts'
      }))
      b.onResolve({ filter: /^quasar$/, namespace: 'mock' }, ({ path }) => ({ path, external: true }))
      b.onResolve({ filter: /^(quasar|#q-app)$/ }, ({ path }) => ({ path, namespace: 'mock' }))
      b.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path }) => ({
        contents: path === '#q-app' ? 'export const defineBoot = fn => fn' : `
          export { useQuasar } from 'quasar'
          export const LocalStorage = new Map()
          LocalStorage.getItem = LocalStorage.get
          LocalStorage.setItem = LocalStorage.set
          export const Notify = { messages: [], create(options) { this.messages.push(options.message) } }
        `
      }))
    }
  }]
})
const { Page, categories, useAwardsStore, useItemStore, nextAwardsBoundary, messages, numberFormats, LocalStorage } =
  await import('./.generated/awards.mjs')

test('an awards 500 or timeout clears the badge without triggering a global notification', async () => {
  const { bootApi, bootI18n, Notify, useAccountStore } = await import('./.generated/awards.mjs')
  const app = createSSRApp(Page)
  const pinia = createPinia()
  app.use(pinia)
  bootI18n({ app })
  bootApi({ app, store: pinia })
  const awards = useAwardsStore(pinia)
  const api = app.config.globalProperties.$api
  let status = 500
  api.defaults.adapter = async config => {
    const response = status ? { status, data: 'failed' } : undefined
    throw Object.assign(new Error('timeout'), { config, response })
  }
  for (status of [500, null]) {
    for (const detail of [false, true]) {
      awards.count = 3
      await awards.load(detail)
      assert.equal(awards.status, 'error')
      assert.equal(awards.count, 0)
      assert.deepEqual(Notify.messages, [])
    }
  }
  status = 403
  await awards.load(false)
  assert.equal(useAccountStore(pinia).battleTagGuide, true)
  status = 500
  await assert.rejects(api.get('/d4/item/base'))
  assert.deepEqual(Notify.messages, ['failed'])
})

const period = { weekStart: '2026-12-14', weekEnd: '2026-12-20', status: 'published' }
const empty = { highPriced: [], bestManners: [], mostSold: [], mostPurchased: [] }

function setup() {
  const app = createSSRApp(Page)
  const pinia = createPinia()
  app.use(pinia)
  return { app, store: useAwardsStore(pinia), items: useItemStore(pinia) }
}

async function render(locale, data, dark = false) {
  const { app, store } = setup()
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/awards', component: Page },
    { path: '/item/:itemid', name: 'itemInfo', component: Page }
  ] })
  app.use(router).use(createI18n({ locale, messages, numberFormats, legacy: false }))
  await router.push('/awards')
  app.use(Quasar, { config: { dark }, components: {
    QSpinner, QCard, QCardSection, QChip, QAvatar, QSkeleton, QSeparator,
    QItem, QItemSection, QItemLabel, QList, QImg
  } }, { req: { headers: {} }, res: {} })
  store.$api = { async get() {
    if (!data) throw Error('offline')
    return { data }
  } }
  await store.load(true)
  const html = await renderToString(app)
  assert.doesNotMatch(html, /2026-12-14|2026-12-20|\(UTC\)/)
  return { html, count: store.count }
}

test('UTC Monday boundary ignores local time and rolls across years', () => {
  assert.equal(nextAwardsBoundary(Date.parse('2026-12-21T08:59:59+09:00')), Date.parse('2026-12-21T00:00Z'))
  assert.equal(nextAwardsBoundary(Date.parse('2026-12-21T09:00:00+09:00')), Date.parse('2026-12-28T00:00Z'))
  assert.equal(nextAwardsBoundary(Date.parse('2026-12-31T12:00Z')), Date.parse('2027-01-04T00:00Z'))
})

test('old and newly written catalogs cannot restore an awards badge', async () => {
  LocalStorage.clear()
  const { items } = setup()
  items.$api = { get: async () => ({ data: { awards: 3, types: ['a'] } }) }
  await items.getBase()
  assert.deepEqual(JSON.parse(LocalStorage.get('base')), { types: ['a'] })
  LocalStorage.set('base', JSON.stringify({ awards: 5, types: ['old'] }))
  const old = setup().items
  await old.getBase()
  assert.deepEqual(old.types, ['old'])
  assert.equal(old.awards, undefined)
})

test('the reward request keeps false market flags and does not cache a past draw', async () => {
  const { items } = setup()
  const requests = []
  items.$api = { async get(path, options) {
    requests.push([path, options])
    return { data: requests.length === 1 ? [{ itemId: '7' }] : [] }
  } }
  items.storage.data = { hardcore: false, ladder: false }
  assert.deepEqual(await items.getReward({ timeout: 5000 }), [{ itemId: '7' }])
  items.storage.data.ladder = true
  assert.deepEqual(await items.getReward({ timeout: 5000 }), [])
  assert.deepEqual(requests, [false, true].map(ladder => [
    '/d4/item/reward', { timeout: 5000, params: { hardcore: false, ladder } }
  ]))
})

test('a rolling API switch preserves legacy ranks and never treats empty legacy arrays as a success', async () => {
  const { store } = setup()
  const old = { ...empty, mostSold: [{ ranking: 2, battleTag: 'R*******', items: 4 }] }
  let data = old
  store.$api = { async get() { return { data } } }
  // The old route ignores summary=1 and returns the four arrays even for a menu request.
  await store.load(false)
  assert.equal(store.count, 1)
  assert.equal(store.data, null)
  await store.load(true)
  assert.equal(store.data.mostSold[0].ranking, 2)
  assert.equal(store.status, 'published')
  assert.equal(store.weekStart, '')
  for (const [response, status, count] of [
    [{ ...empty, ...period, status: 'pending' }, 'pending', 0],
    [{ ...empty, ...period }, 'published', 0],
    [{ ...old, ...period }, 'published', 1],
    [empty, 'delayed', 0]
  ]) {
    data = response
    await store.load(true)
    assert.deepEqual([store.status, store.count, store.weekStart], [status, count, response.weekStart ?? ''])
    assert.deepEqual(store.data?.mostSold ?? [], response.mostSold)
  }
  const { html, count } = await render('ko', old)
  assert.equal(count, 1)
  assert.ok(html.includes(messages.ko.awards.vacant))
  assert.match(html, /2\.\s*R\*{7}/)
  assert.doesNotMatch(html, /1\.\s*R\*{7}/)
})

test('a new week, failed requests and retries cannot reuse a previous result', async () => {
  const { store } = setup()
  const data = { ...empty, ...period, mostSold: [{ ranking: 1, battleTag: 'Member' }] }
  const responses = [data, { ...data, status: 'pending' }, null, data, { ...period, count: 0 }]
  store.$api = { async get() {
    const next = responses.shift()
    if (!next) throw Error('offline')
    return { data: next }
  } }
  for (const [status, count, detail] of [
    ['published', 1, true], ['pending', 0, true], ['error', 0, true],
    ['published', 1, true], ['published', 0, false]
  ]) {
    await store.load(detail)
    assert.equal(store.status, status)
    assert.equal(store.count, count)
    assert.equal(store.data?.mostSold[0].battleTag, count ? 'Member' : undefined)
  }
})

test('summary and detail do not race, and a signed response cannot return after clearing', async () => {
  const { store } = setup()
  const calls = []
  store.$api = { get: (path, options) => new Promise(resolve => calls.push({ path, options, resolve })) }
  const summary = store.load(false)
  const detail = store.load(true)
  assert.deepEqual(calls[0].options.params, { summary: 1 })
  assert.equal(calls[1].options.params, undefined)
  const data = { ...empty, ...period, mostSold: [{ ranking: 2, battleTag: 'private' }] }
  calls[1].resolve({ data })
  calls[0].resolve({ data: { ...period, count: 4 } })
  await Promise.all([detail, summary])
  assert.equal(store.count, 1)
  const later = store.load(true)
  store.clear()
  calls[2].resolve({ data })
  await later
  assert.equal(store.count, 0)
  assert.equal(store.data, null)
  for (const response of [{ ...period, count: 5 }, { ...period, status: 'pending', count: 5 }, empty]) {
    store.$api = { get: async () => ({ data: response }) }
    await store.load(false)
    assert.equal(store.count, response.status === 'published' ? 5 : 0)
    assert.equal(store.data, null)
  }
  assert.equal(store.status, 'delayed')
})

for (const locale of ['ko', 'en']) {
  const labels = messages[locale].awards
  test(locale + ' keeps the delay notice and themed refresh button in both themes', async () => {
    for (const dark of [false, true]) {
      const { html } = await render(locale, { ...empty, ...period, status: 'delayed' }, dark)
      assert.ok(html.includes(labels.delayed))
      const button = html.match(/<button\b[^>]*>/)?.[0]
      assert.ok(button?.includes('aria-label="' + messages[locale].btn.refresh + '"'))
      assert.ok(button.includes(dark ? 'var(--q-primary)' : 'var(--dialog-action-primary)'))
      assert.ok(button.includes('var(--q-light-page)'))
    }
  })

  test(locale + ' separates pending, delayed, final empty and request errors', async () => {
    for (const status of ['pending', 'delayed', 'published', 'error']) {
      const { html, count } = await render(locale, status === 'error' ? null : { ...empty, ...period, status })
      assert.equal(count, 0)
      assert.ok(html.includes(labels[status === 'published' ? 'noData' : status]))
      assert.equal(html.includes(messages[locale].btn.refresh), status !== 'published')
      assert.doesNotMatch(html, /class="[^"]*egg/)
    }
  })

  test(locale + ' keeps rank 2 in each category and reserves winner cards for rank 1', async () => {
    const runner = { ranking: 2, battleTag: 'Runner', good: 0.4, items: 4, itemId: 45, itemName: 'Helm', price: '200000' }
    const winner = { ...runner, ranking: 1, battleTag: 'Winner', itemId: 44 }
    for (const rows of [[runner], [winner, runner]]) {
      const { html, count } = await render(locale, {
        ...period, ...Object.fromEntries(categories.map(key => [key, rows]))
      })
      assert.equal(count, rows.length * 4)
      assert.equal(html.split(labels.vacant).length - 1, rows.length === 1 ? 4 : 0)
      assert.equal(html.split('Runner').length - 1, 4)
      assert.equal(html.split('Winner').length - 1, rows.length === 1 ? 0 : 4)
      assert.equal(html.includes('egg'), rows.length === 2)
      assert.match(html, /2\.\s*Runner/)
      assert.doesNotMatch(html, /1\.\s*Runner/)
      assert.match(html, /href="\/item\/45"/)
    }
  })
}
