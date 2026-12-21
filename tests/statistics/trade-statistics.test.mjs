import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import { createPinia, setActivePinia } from 'pinia'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import { parse, compileScript } from 'vue/compiler-sfc'
import { Quasar } from 'quasar'

const source = readFileSync('src/pages/TradeStatisticsPage.vue', 'utf8')
const compiled = compileScript(parse(source, { filename: 'TradeStatisticsPage.vue' }).descriptor, {
  id: 'statistics', inlineTemplate: true, templateOptions: { ssr: true }
})
// Render the real page with memory routing and no HTTP or browser.
await build({
  stdin: { contents: compiled.content + `
    export * from 'src/common/trade-statistics'
    export { checkName, checkSearchName } from 'src/common/item-name'
    export { useStatisticsStore }
    export { default as ko } from 'src/i18n/ko'
    export { default as en } from 'src/i18n/en'
  `, resolveDir: process.cwd(), loader: 'ts' },
  alias: { src: process.cwd() + '/src', stores: process.cwd() + '/src/stores', components: process.cwd() + '/src/components' },
  bundle: true, platform: 'node', format: 'esm', outfile: 'tests/statistics/.generated/statistics.mjs',
  external: ['vue', 'vue-router', 'pinia', 'vue-i18n', 'quasar'],
  plugins: [{
    name: 'test-catalog',
    setup(b) {
      b.onLoad({ filter: /\.vue$/ }, ({ path }) => ({
        contents: compileScript(parse(readFileSync(path, 'utf8'), { filename: path }).descriptor, {
          id: path, inlineTemplate: true, templateOptions: { ssr: true }
        }).content, loader: 'ts'
      }))
      b.onResolve({ filter: /^(src\/common|stores\/(global|item)-store)$/ }, args => ({ path: args.path, namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
        contents: `
          export const useGlobalStore = () => ({ catalogReady: true })
          export const useItemStore = () => ({
            findRune: () => ({ label: 'Bac', type: 'ritual' }),
            findEquipClass: slot => ({
              axe: { label: 'Axe', type: 'weapon' },
              sword: { label: 'Sword', type: 'weapon' },
              charm: { label: 'Charm', type: 'inventory' },
              horadricseal: { label: 'Horadric Seal', type: 'inventory' },
              material: { label: 'Material', type: 'inventory' },
              unsupported: { label: 'Unsupported', type: 'armor' }
            })[slot],
            findQuality: key => ({ label: key[0].toUpperCase() + key.slice(1) }),
            fixedItems: { data: [
              { value: 1, label: 'Fixed', quality: 'mythic', sort: 1 },
              { value: 15011, label: 'Spirit', equipmentClass: 'axe' },
              { value: 15019, label: 'Spirit', equipmentClass: 'sword' }
            ] },
            findAspect: () => ({ aspectName: 'Aspect of Test' }),
            findGem: () => ({ label: 'Chipped Ruby', qualityName: 'Chipped' }),
            findSummoning: () => ({ label: 'Abhorrent Heart' })
          })
        `
      }))
    }
  }]
})
const { default: Page, useStatisticsStore, dailySeries, statisticsFilters, summarize, matchesProduct, checkName, checkSearchName, ko, en } =
  await import('./.generated/statistics.mjs')
const sample = {
  since: '2026-09-16', through: '2026-12-15', updatedAt: '2026-12-14T15:00:01Z', season: 16,
  stale: false, markets: ['all', 's16'],
  items: [{ product: 'rune:bac', completed: 8, direct: 7, samples: 5,
    gold: { low: 200000, median: 300000, high: 400000 } }],
  daily: [{ day: '2026-12-15', completed: 8 }]
}

test('KST calendar days, leap day, true zeroes and header totals', () => {
  const values = dailySeries(sample)
  assert.equal(values.length, 91)
  assert.deepEqual(values[0], { day: '2026-09-16', completed: 0 })
  assert.deepEqual(values.at(-1), sample.daily[0])
  assert.equal(dailySeries({ ...sample, since: '2024-02-28', through: '2024-03-01' }).length, 3)
  assert.deepEqual(summarize(sample.items), { completed: 8, direct: 7, others: 1 })
})

test('chart dates stay on the KST calendar across viewer time zones', () => {
  const original = process.env.TZ
  try {
    process.env.TZ = 'Asia/Seoul'
    const days = dailySeries(sample)
    process.env.TZ = 'America/Los_Angeles'
    assert.deepEqual(dailySeries(sample), days)
  } finally {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  }
})

test('filters fall back safely and product search ignores case, width and whitespace', () => {
  assert.deepEqual(statisticsFilters({ period: '4m', market: ['all'], product: 'a/b' }),
    { period: '3m', market: 'all', product: '' })
  assert.ok(matchesProduct('Ｂａｃ Rune', 'bacrune'))
  assert.ok(matchesProduct('상급 소굴 열쇠', '소굴열쇠'))
})

test('accented item names work for search without relaxing the registration rules', () => {
  assert.ok(matchesProduct('Berú', 'beru'))
  assert.ok(checkSearchName('Berú'))
  assert.ok(checkSearchName('도검'))
  assert.equal(checkName('Berú'), false)
  assert.equal(checkSearchName('a'.repeat(257)), false)
  assert.equal(checkSearchName('Berú<>'), false)
})

test('a late failure cannot hide the newer results', async () => {
  setActivePinia(createPinia())
  const stats = useStatisticsStore()
  let fail
  stats.$api = { get: (_, { params }) => params.market === 'all'
    ? new Promise((resolve, reject) => { fail = reject }) : Promise.resolve({ data: sample }) }
  const old = stats.load({})
  await stats.load({ market: 's16' })
  fail(new Error())
  await old
  assert.equal(stats.data.items[0].completed, 8)
  assert.equal(stats.failed, false)
  assert.equal(stats.loading, false)
})

test('a failed refresh preserves the same view but never presents it for a different market', async () => {
  setActivePinia(createPinia())
  const stats = useStatisticsStore()
  stats.$api = { get: async () => ({ data: { ...sample } }) }
  await stats.load({ market: 's16' })
  stats.$api.get = async () => { throw new Error() }
  await stats.load({ market: 's16' })
  assert.equal(stats.data.stale, true)
  assert.equal(stats.failed, false)
  await stats.load({ market: 's15' })
  assert.equal(stats.data, null)
  assert.equal(stats.failed, true)
})

async function render(locale, query, data) {
  const app = createSSRApp(Page)
  const store = createPinia()
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/statistics', component: Page, name: 'statistics' }] })
  app.use(store).use(router).use(createI18n({ locale, messages: { ko, en }, legacy: false }))
  await router.push({ name: 'statistics', query })
  const stats = useStatisticsStore(store)
  stats.$api = { get: async () => {
    if (!data) throw new Error()
    return { data }
  } }
  const ssrContext = { req: { headers: {} }, res: {} }
  app.use(Quasar, {}, ssrContext)
  await Page.preFetch({ store, ssrContext, currentRoute: router.currentRoute.value })
  return { html: await renderToString(app), status: ssrContext.res.statusCode }
}

test('current and delayed listings and details show totals without the date range, status or timestamp', async () => {
  for (const locale of ['ko', 'en']) {
    for (const stale of [false, true]) {
      for (const query of [{}, { product: 'rune:bac' }]) {
        const { html } = await render(locale, query, { ...sample, stale })
        assert.match(html, /<strong[^>]*>8(건)?<\/strong>/)
        assert.doesNotMatch(html, /<time\b|2026-09-16 – 2026-12-15|15:00 UTC/)
        assert.doesNotMatch(html, /집계가 지연|마지막 날 집계 중|Refresh delayed|Last day in progress/)
      }
    }
  }
})

test('KO overview and EN item detail render a chart, labels and eligible prices', async () => {
  const { html } = await render('ko', {}, sample)
  assert.doesNotMatch(html, /<h1\b/)
  assert.match(html, /거래가 많았던 품목/)
  assert.match(html, /Bac 룬/)
  assert.equal(html.match(/class="bar"/g).length, 91)
  const detail = await render('en', { market: 's16', product: 'rune:bac' }, sample)
  assert.match(detail.html, /Bac Rune/)
  assert.match(detail.html, /300K Gold/i)
  assert.match(detail.html, /5 samples/)
})

test('date labels use the actual bar columns and show the whole week', async () => {
  for (const [since, columns] of [
    ['2026-12-09', [1, 2, 3, 4, 5, 6, 7]],
    ['2026-11-16', [1, 8, 16, 23, 30]],
    ['2026-09-16', [1, 24, 46, 69, 91]]
  ]) {
    const data = { ...sample, since }
    const { html } = await render('en', {}, data)
    const days = dailySeries(data)
    const labels = [...html.matchAll(/grid-column:(\d+);[^>]*>(\d\d-\d\d)</g)]
    assert.deepEqual(labels.map(m => [Number(m[1]), m[2]]), columns.map(c => [c, days[c - 1].day.slice(5)]))
  }
})

test('identical fixed item names include the equipment class even without completions', async () => {
  const items = ['fixed:15011', 'fixed:15019'].map(product => ({ ...sample.items[0], product }))
  const list = await render('en', {}, { ...sample, items })
  assert.ok(list.html.includes('Spirit (Axe)') && list.html.includes('Spirit (Sword)'))
  const empty = await render('en', { product: 'fixed:15019' }, { ...sample, items: [], daily: [] })
  assert.ok(empty.html.includes('Spirit (Sword)'))
  assert.match(empty.html, /No completed listings for this item/)
  assert.doesNotMatch(empty.html, /class="totals"|class="bar"/)
})

test('aspects have their own explanation and one sample is singular', async () => {
  const product = 'aspect:2487'
  const item = { ...sample.items[0], samples: 1, gold: null }
  const aspect = await render('en', { product, market: 's15' }, { ...sample, items: [{ ...item, product }] })
  assert.match(aspect.html, /Only completion counts are shown for aspects/)
  assert.doesNotMatch(aspect.html, /Equipment prices vary/)
  const rune = await render('en', { product: item.product, market: 's15' }, { ...sample, items: [item] })
  assert.match(rune.html, /1 sample</)
  assert.doesNotMatch(rune.html, /1 samples/)
})

test('equipment uses its class image and detail totals exclude other listings', async () => {
  const axe = { product: 'gear:legendary:axe', completed: 2, direct: 1, samples: 0, gold: null }
  const data = { ...sample, items: [...sample.items, axe] }
  const list = await render('en', {}, data)
  assert.match(list.html, /href="[^"]*product=gear(:|%3A)legendary(:|%3A)axe"/i)
  const selectedPeriod = list.html.match(/<button[^>]*aria-pressed="true"[^>]*>/g)
  assert.equal(selectedPeriod?.length, 1)
  assert.match(selectedPeriod[0], /\bbg-primary\b/)
  const detail = await render('en', { product: axe.product }, data)
  assert.ok(detail.html.includes('/images/items/weapon/axe/0.webp'))
  assert.ok(detail.html.includes('Legendary Axe'))
  assert.ok(detail.html.includes('Equipment prices vary'))
  assert.deepEqual([...detail.html.matchAll(/<strong[^>]*>(\d+)<\/strong>/g)].map(m => m[1]), ['2', '1', '1'])
  assert.ok(!detail.html.includes('Search listings'))
})

test('all seven inventory gear products use the existing representative WebP in both lists and details', async () => {
  const items = [
    'gear:mythic:charm', 'gear:set:charm', 'gear:unique:charm', 'gear:normal:charm',
    'gear:rare:charm', 'gear:legendary:horadricseal', 'gear:unique:horadricseal'
  ].map(product => ({ product, completed: 2, direct: 1, samples: 0, gold: null }))
  const images = items.map(({ product }) => '/images/items/inventory/' + product.split(':')[2] + '/0.webp')
  for (const image of new Set(images)) {
    const bytes = readFileSync('public' + image)
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')
  }
  for (const locale of ['ko', 'en']) {
    const data = { ...sample, items }
    const list = await render(locale, {}, data)
    assert.deepEqual([...list.html.matchAll(/<img[^>]* src="(\/images\/items\/[^"]+)"/g)].map(m => m[1]), images)
    for (const [i, { product }] of items.entries()) {
      const detail = await render(locale, { product }, data)
      assert.ok(detail.html.includes('src="' + images[i] + '"'), product)
      assert.doesNotMatch(detail.html, /unknown\.webp/)
    }
  }
})

test('unmapped slots fall back safely alongside fixed items, materials, gems and runes', async () => {
  const products = ['gear:rare:material', 'gear:rare:unsupported', 'gear:rare:missing',
    'fixed:1', 'summoning:abhorrentheart', 'gem:chipped_ruby', 'rune:bac']
  const items = products.map(product => ({ product, completed: 2, direct: 1, samples: 0, gold: null }))
  const { html } = await render('en', {}, { ...sample, items })
  assert.deepEqual([...html.matchAll(/<img[^>]* src="(\/images\/[^"]+\.webp)"/g)].map(m => m[1]), [
    '/images/unknown.webp', '/images/unknown.webp', '/images/unknown.webp',
    '/images/items/fixed/mythic-1.webp', '/images/items/consumables/summoning/abhorrentheart.webp',
    '/images/items/inventory/gem/chipped_ruby.webp', '/images/items/rune/ritual/bac.webp'
  ])
  const detail = await render('ko', { product: products[0] }, { ...sample, items })
  assert.ok(detail.html.includes('src="/images/unknown.webp"'))
  assert.ok(!detail.html.includes('/images/items/inventory/material/'))
})

test('low samples, service failure and empty filters have distinct output', async () => {
  const { html } = await render('ko', { market: 's16' }, {
    ...sample, items: [{ ...sample.items[0], samples: 4, gold: null }]
  })
  assert.match(html, /표본 부족/)
  const empty = await render('en', {}, { ...sample, items: [], daily: [] })
  assert.match(empty.html, /No completed listings/)
  const failed = await render('ko', {}, null)
  assert.equal(failed.status, 503)
  assert.match(failed.html, /다시 시도/)
})
