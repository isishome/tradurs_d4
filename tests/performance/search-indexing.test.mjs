import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import axios from 'axios'
import { renderToString } from 'vue/server-renderer'
import createApp from '../../dist/ssr/server/server-entry.js'
import { legacyRunewords } from '../../src/data/legacy-runewords.ts'
import { runeUpgradeRecipes } from '../../src/data/legacy-rune-upgrades.ts'
import { enMessages, koMessages, renderMiddleware } from './.generated/loaders.mjs'

const origin = 'https://d4.tradurs.com'
const activeItem = {
  itemId: '1000', name: 'Test Active Item', power: 800, level: 60, quantity: 1,
  price: { currency: 'gold', currencyValue: '200000', quantity: 1 }
}
const catalogItem = {
  itemId: '1003', name: '', itemType: 'consumables', itemTypeValue1: 'summoning',
  itemTypeValue2: 'test-material', quantity: 3,
  price: { currency: 'gold', currencyValue: '200000', quantity: 1 }
}
const listings = new Map([activeItem, catalogItem].map(item => [item.itemId, item]))

const originalAdapter = axios.defaults.adapter
const itemQueries = []
axios.defaults.adapter = async config => {
  let data
  switch (config.url) {
    case '/account/signed':
      data = config.headers.get('Cookie') === 'signed' ? { id: 'enc-id' } : {}
      break
    case '/d4/account/storage':
      data = { ladder: true, hardcore: false }
      break
    case '/account/messages/unread':
      data = { unread: 0 }
      break
    case '/d4/trade-statistics':
      if (config.params.period === '7d') throw new Error('statistics unavailable')
      data = {
        since: '2026-09-16', through: '2026-12-15', updatedAt: '2026-12-14T15:00:01Z', season: 16,
        markets: ['all', 's16'], stale: false,
        items: [{ product: 'rune:bac', completed: 7, direct: 4, samples: 0, gold: null }],
        daily: [{ day: '2026-12-15', completed: 7 }]
      }
      break
    case '/d4/item': {
      const { itemId } = JSON.parse(config.data)
      itemQueries.push({ itemId, language: config.headers.get('Accept-Language') })
      if (itemId === '1002') throw new Error('listing API temporarily unavailable')
      data = listings.has(itemId) ? [{ ...listings.get(itemId) }] : []
      break
    }
    case '/d4/item/1000/related':
      throw new Error('related items unavailable')
    case '/d4/item/1003/related':
      data = { sellerItems: [], similarItems: [] }
      break
    default:
      assert.fail(`Unexpected API request ${config.url}`)
  }
  return { data, status: 200, statusText: 'OK', headers: {}, config }
}
test.after(() => { axios.defaults.adapter = originalAdapter })

let handleRequest
renderMiddleware({
  app: { get(_path, handler) { handleRequest = handler } },
  resolve: { urlPath: path => path },
  async render({ req, res }) {
    const callbacks = []
    const context = {
      req, res,
      _meta: { htmlAttrs: '', headTags: '', bodyAttrs: '', bodyTags: '' },
      onRendered(fn) { callbacks.push(fn) }
    }
    const body = await renderToString(await createApp(context), context)
    for (const fn of callbacks) await fn()
    return `<html ${context._meta.htmlAttrs}><head>${context._meta.headTags}</head><body>${body}</body></html>`
  },
  serve: {}
})

async function get(url, cookie = '') {
  const headers = new Map()
  const response = {
    statusCode: 200,
    headers,
    setHeader(name, value) { headers.set(name.toLowerCase(), value) },
    getHeader(name) { return headers.get(name.toLowerCase()) },
    status(code) { this.statusCode = code; return this },
    send(body) { this.body = body },
    redirect(code, target) { this.statusCode = code; this.setHeader('Location', target) }
  }
  await handleRequest({ url, headers: { cookie, 'user-agent': 'Mozilla/5.0 (iPhone) Mobile' } }, response)
  return response
}

function assertCanonical(body, ko, en, language) {
  const href = language === 'ko' ? ko : en
  assert.ok(body.includes(`rel="canonical" href="${origin}${href}"`), href)
  assert.ok(body.includes(`hreflang="ko" href="${origin}${ko}"`), ko)
  assert.ok(body.includes(`hreflang="en" href="${origin}${en}"`), en)
}

function assertTradeMenu(body, href, active, url) {
  const links = [...body.matchAll(/<a\b[^>]*>/g)]
    .filter(([tag]) => tag.includes(`href="${href}"`))
    .map(([tag]) => tag.match(/\bclass="([^"]*)"/)?.[1].split(/\s+/))
    .filter(classes => classes?.includes('q-item'))
  assert.equal(links.length, 1, url)
  // Quasar's active class sets the text color independently of our underline.
  assert.equal(links[0].includes('q-router-link--active'), active, url)
  assert.equal(links[0].includes('active'), active, url)
}

test('first-page and Korean aliases redirect in one hop and preserve meaningful parameters', async () => {
  for (const [from, to] of [
    ['/?page', '/'], ['/?page=1', '/'], ['/ko', '/'],
    ['/ko/?page=1&source=test', '/?source=test'],
    ['/ko?page=2', '/?page=2'], ['/en/?page=1', '/en'],
    ['/ko/knowledge/runewords/rain', '/knowledge/runewords/rain'],
    ['/ko/item/254055', '/item/254055']
  ]) {
    const response = await get(from)
    assert.equal(response.statusCode, 301, from)
    assert.equal(response.headers.get('location'), to, from)
  }
  const pageTwo = await get('/en?page=2')
  assert.equal(pageTwo.statusCode, 200)
  assertCanonical(pageTwo.body, '/?page=2', '/en?page=2', 'en')
  assertTradeMenu(pageTwo.body, '/en', true, '/en?page=2')
})

test('each main route has one localized mobile heading and only the list highlights its trade link', async () => {
  const paths = {
    tradeList: '', itemInfo: '/item/1000', statistics: '/statistics', awards: '/awards',
    knowledgeRuneword: '/knowledge/runewords', knowledgeRuneRecipe: '/knowledge/rune-recipes',
    support: '/support', messages: '/messages', blocks: '/blocks', history: '/history'
  }
  for (const [prefix, messages] of [['', koMessages], ['/en', enMessages]]) {
    for (const [name, path] of Object.entries(paths)) {
      const url = prefix + path || '/'
      const page = await get(url, ['messages', 'blocks', 'history'].includes(name) ? 'signed' : '')
      assert.equal(page.statusCode, 200, url)
      assertTradeMenu(page.body, prefix || '/', name === 'tradeList', url)
      const headings = [...page.body.matchAll(/<h1\b[^>]*\bmobile-page-title\b[^>]*>([^<]*)<\/h1>/g)]
      assert.deepEqual(headings.map(m => m[1].trim()), [messages.page[name]], url)
      assert.match(headings[0][0], /\btext-h6\b/, url)
      assert.match(headings[0][0], /\btext-weight-bold\b/, url)
    }
  }
})

test('account pages redirect a guest and respond privately to a signed-in user', async () => {
  for (const [url, target] of [
    ['/blocks', '/'], ['/ko/messages', '/'], ['/history', '/'],
    ['/messages', '/'], ['/en/blocks', '/en']
  ]) {
    const response = await get(url)
    assert.equal(response.statusCode, 302, url)
    assert.equal(response.headers.get('location'), target, url)
    assert.equal(response.headers.get('cache-control'), 'private, no-store', url)
  }
  const signed = await get('/en/messages', 'signed')
  assert.equal(signed.statusCode, 200)
  assert.equal(signed.headers.get('cache-control'), 'private, no-store')
  assert.match(signed.body, /name="robots" content="noindex"/)
  assert.doesNotMatch(signed.body, /rel="canonical"/)
  const history = await get('/history', 'signed')
  assert.equal(history.statusCode, 200)
  assert.equal(history.headers.get('cache-control'), 'private, no-store')
})

test('missing paths and listings return 404 and failed listing reads return 503', async () => {
  const initialQueryCount = itemQueries.length
  for (const url of ['/support/yolk5', '/support/unknown', '/en/wrong-path', '/item/no-id',
    '/en/knowledge/rune-recipes/unknown', '/knowledge/runewords/unknown']) {
    const response = await get(url)
    assert.equal(response.statusCode, 404, url)
    assert.match(response.body, /name="robots" content="noindex"/, url)
    assert.doesNotMatch(response.body, /rel="canonical"/, url)
  }
  assert.equal(itemQueries.length, initialQueryCount)
  for (const [prefix, itemId, status, heading] of [
    ['', '1001', 404, '페이지를 찾을 수 없습니다'],
    ['/en', '1001', 404, 'Page not found'],
    ['', '1002', 503, '데이터 서버에 문제가 발생했습니다'],
    ['/en', '1002', 503, 'A problem has occurred with the data server']
  ]) {
    const url = `${prefix}/item/${itemId}`
    const response = await get(url)
    assert.equal(response.statusCode, status, url)
    assert.match(response.body, new RegExp(`<h2[^>]*>${heading}</h2>`), url)
    assert.match(response.body, /name="robots" content="noindex"/, url)
    assert.doesNotMatch(response.body, /rel="canonical"|item-summary/, url)
  }
})

test('valid listings render localized initial HTML while the catalog loads in the browser', async () => {
  for (const [lang, prefix, heading, power, level, quantity, gold] of [
    ['ko', '', '아이템 정보', '아이템 위력 800', '요구 레벨 60', '수량 3', '20만 금화'],
    ['en', '/en', 'Item Information', '800 Item Power', 'Requires Level 60', 'Quantity 3', '200K Gold']
  ]) {
    const named = await get(`${prefix}/item/1000`)
    assert.equal(named.statusCode, 200)
    assert.deepEqual(itemQueries.at(-1), { itemId: '1000', language: lang })
    assert.match(named.body, /<h2[^>]*>Test Active Item<\/h2>/)
    assert.doesNotMatch(named.body, /<h2[^>]*item-summary-fallback/)
    assert.match(named.body, /<title>Test Active Item - /)
    for (const text of [power, level, gold]) assert.ok(named.body.includes(text), text)
    assertCanonical(named.body, '/item/1000', '/en/item/1000', lang)

    const catalog = await get(`${prefix}/item/1003`)
    assert.equal(catalog.statusCode, 200)
    assert.deepEqual(itemQueries.at(-1), { itemId: '1003', language: lang })
    assert.match(catalog.body, new RegExp(`<h2[^>]*item-summary-fallback[^>]*>${heading}</h2>`))
    assert.match(catalog.body, new RegExp(`<title>${heading} - `))
    for (const text of [quantity, gold]) assert.ok(catalog.body.includes(text), text)
    assert.doesNotMatch(catalog.body, /알 수 없는 아이템|Unknown Item/)
    assertCanonical(catalog.body, '/item/1003', '/en/item/1003', lang)
  }
})

test('knowledge pages keep the description in metadata and show the search field without an intro', async () => {
  for (const [prefix, messages] of [['', koMessages], ['/en', enMessages]]) {
    for (const [path, labels] of [
      ['/knowledge/runewords', messages.runewordKnowledge],
      ['/knowledge/rune-recipes', messages.runeUpgradeKnowledge]
    ]) {
      const url = prefix + path
      const page = await get(url)
      const [head, body] = page.body.split('</head>')
      assert.ok(head.includes(labels.description), url)
      assert.ok(!body.includes(labels.description), url)
      assert.match(body, /<label[^>]*class="[^"]*\bq-field\b[^"]*\bq-mb-md\b[^"]*"/, url)
      assert.ok(body.includes('aria-label="' + labels.search + '"'), url)
    }
  }
})

test('help and knowledge pages render public content and link to the intended canonical URLs', async () => {
  const help = await get('/en/support/greater')
  assert.equal(help.statusCode, 200)
  assertCanonical(help.body, '/support', '/en/support', 'en')
  assert.match(help.body, /id="help-allow"/)
  assert.match(help.body, /id="help-qna"/)
  assert.match(help.body, /\/images\/help\/greater\//)
  assert.doesNotMatch(help.body, /\/images\/help\/allow\//)
  assert.match(help.body, /AdBlock/)

  const runeword = await get('/knowledge/runewords/rain')
  assert.equal(runeword.statusCode, 200)
  assertCanonical(runeword.body, '/knowledge/runewords/rain', '/en/knowledge/runewords/rain', 'ko')
  assert.match(runeword.body, /<h2[^>]*>비<\/h2>/)
  assert.match(runeword.body, /href="\/knowledge\/runewords\/edge"/)
  const recipe = await get('/en/knowledge/rune-recipes/ral-ort')
  assert.equal(recipe.statusCode, 200)
  assertCanonical(recipe.body, '/knowledge/rune-recipes/ral-ort', '/en/knowledge/rune-recipes/ral-ort', 'en')
  assert.match(recipe.body, /<h2[^>]*>Ral → Ort<\/h2>/)
  assert.match(recipe.body, /Required Materials/)
  assert.match(recipe.body, /href="\/en\/knowledge\/rune-recipes\/tir-eth"/)
})

test('public statistics render initial totals, canonical URLs and a retry on service failure', async () => {
  for (const [path, lang, heading] of [['/statistics', 'ko', '거래 통계'], ['/en/statistics?market=s16', 'en', 'Trade Stats']]) {
    const page = await get(path)
    assert.equal(page.statusCode, 200)
    assertCanonical(page.body, '/statistics', '/en/statistics', lang)
    assert.ok(page.body.includes(heading))
    assert.doesNotMatch(page.body, /datetime="2026-12-14T15:00:01Z"|2026-12-14 15:00 UTC/)
    assert.doesNotMatch(page.body, /2026-09-16 – 2026-12-15|마지막 날 집계 중|Last day in progress/)
    assert.match(page.body, /<strong[^>]*>7(건)?<\/strong>/)
  }
  const failed = await get('/statistics?period=7d')
  assert.equal(failed.statusCode, 503)
  assert.match(failed.body, /다시 시도/)
})

test('deployed sitemap covers canonical knowledge pages and robots covers private routes', async () => {
  const readPublic = name => readFile(new URL(`../../dist/ssr/client/${name}`, import.meta.url), 'utf8')
  const [sitemap, robots] = await Promise.all([readPublic('sitemap.xml'), readPublic('robots.txt')])
  const routes = [
    '/awards', '/statistics', '/support', '/knowledge/runewords', '/knowledge/rune-recipes',
    ...legacyRunewords.map(({ key }) => `/knowledge/runewords/${key}`),
    ...runeUpgradeRecipes.map(({ key }) => `/knowledge/rune-recipes/${key}`)
  ]
  const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1])
  assert.deepEqual(urls.sort(), [
    `${origin}/`, `${origin}/en`,
    ...routes.flatMap(route => [`${origin}${route}`, `${origin}/en${route}`])
  ].sort())
  for (const lang of ['', '/en', '/ko']) {
    for (const name of ['messages', 'blocks', 'history']) {
      assert.ok(robots.split(/\r?\n/).includes(`Disallow: ${lang}/${name}`))
    }
  }
})
