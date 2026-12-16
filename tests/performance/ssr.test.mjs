import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import axios from 'axios'
import { renderToString } from 'vue/server-renderer'
import { parse } from '@vue/compiler-dom'
import { resolveMessages, koMessages, enMessages } from './.generated/loaders.mjs'

// Import only the renderer factory. Never import index.js/start a webserver.
const createApp = (await import('../../dist/ssr/server/server-entry.js')).default

// Inspect the original SSR tree, before a browser can repair invalid nesting.
function assertValidShell(html) {
  const attr = (node, name) => node.props?.find(prop => prop.name === name)
  const blocks = new Set(['div', 'h1', 'h2', 'h3', 'p', 'section', 'ul', 'ol'])
  function visit(node, parents = []) {
    if (node.type === 1) {
      assert.equal(node.tag === 'a' && !!attr(node, 'tag'), false, 'invalid anchor tag attribute')
      if (node.tag === 'img') assert.ok(attr(node, 'alt'), 'img needs alt')
      if (attr(node, 'tabindex')) {
        assert.equal(parents.some(p => p.tag === 'a' || attr(p, 'role')?.value?.content === 'button'), false,
          'focusable descendant of link/button role')
      }
      if (blocks.has(node.tag)) {
        assert.equal(parents.some(p => ['span', 'label', 'button'].includes(p.tag)), false,
          `${node.tag} inside phrasing content`)
      }
      parents = [...parents, node]
    }
    for (const child of node.children || []) visit(child, parents)
  }
  visit(parse(html))
}

const contextFor = (url, cookie = '', desktop = false) => {
  const callbacks = []
  return {
    req: { url, headers: { cookie, 'user-agent': desktop ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/136.0.0.0 Safari/537.36' : 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' } },
    res: { setHeader() {}, getHeader() {} },
    _meta: { htmlAttrs: '', headTags: '', bodyAttrs: '', bodyTags: '' },
    onRendered: fn => callbacks.push(fn),
    finish: async () => { for (const fn of callbacks) await fn() }
  }
}

test('production SSR outputs the localized trade shell without catalog requests', async () => {
  const previous = axios.defaults.adapter
  const requests = []
  axios.defaults.adapter = async config => {
    requests.push(config.url)
    // Force overlapping boot/prefetch requests without using a server or network.
    await new Promise(resolve => setImmediate(resolve))
    let data
    if (config.url === '/account/signed') data = {}
    else if (config.url === '/d4/account/storage') data = { ladder: config.headers.Cookie !== 'eternal', hardcore: false }
    else if (config.url === '/account/messages/unread') data = { unread: 0 }
    else throw new Error(`Unexpected live API request: ${config.url}`)
    return { data, status: 200, statusText: 'OK', headers: {}, config }
  }
  try {
    const contexts = [contextFor('/'), contextFor('/en'), contextFor('/', 'eternal'), contextFor('/', '', true), contextFor('/')]
    const apps = await Promise.all(contexts.map(context => createApp(context)))
    assert.notEqual(apps[0].config.globalProperties.$api, apps[1].config.globalProperties.$api)
    assert.equal(apps[0].config.globalProperties.$api.defaults.headers.common['Accept-Language'], 'ko')
    assert.equal(apps[1].config.globalProperties.$api.defaults.headers.common['Accept-Language'], 'en')
    const html = await Promise.all(apps.map((app, i) => renderToString(app, contexts[i])))
    // App/MainLayout select the route locale during setup, i.e. while rendering.
    assert.equal(apps[0].config.globalProperties.$t('item.unknown'), '알 수 없는 아이템')
    assert.equal(apps[1].config.globalProperties.$t('item.unknown'), 'Unknown Item')
    assert.equal(apps[0].config.globalProperties.$n(12000, 'goldCompact'), '1.2만')
    assert.equal(apps[1].config.globalProperties.$n(12000, 'goldCompact'), '12K')
    for (const [index, source] of [[0, koMessages], [1, enMessages], [4, koMessages]]) {
      const gp = apps[index].config.globalProperties
      for (const [key, expected] of [
        ['notice.contents', source.notice.contents],
        ['support', source.support],
        ['sort.options', source.sort.options]
      ]) {
        const raw = gp.$tm(key)
        const before = JSON.stringify(raw)
        const resolved = resolveMessages(raw, key === 'support' ? message => gp.$rt(message, { x: '{x}' }) : gp.$rt)
        assert.deepEqual(resolved, expected, `${contexts[index].req.url}: ${key}`)
        assert.equal(JSON.stringify(raw), before, 'resolution must not mutate locale resources')
      }
    }
    await Promise.all(contexts.map(context => context.finish()))
    for (const body of html) {
      assertValidShell(body)
      assert.match(body, /Tradurs Logo Image/)
      assert.match(body, /<input[^>]*id="header-item-search"/)
      assert.doesNotMatch(body, /disabled-control-hint/)
      assert.match(body, /trade-placeholder/)
      assert.match(body, /class="[^"]*trade-page-container[^"]*"[^>]*style="[^"]*padding-top:66px/)
      assert.match(body, /header-wide/)
      assert.match(body, /header-narrow/)
      assert.doesNotMatch(body, /class="[^"]*header-(?:wide|narrow)[^"]*"[^>]*style="[^"]*display:none/)
      assert.doesNotMatch(body, /q-spinner/)
    }
    for (const [index, locale] of ['ko', 'en'].entries()) {
      const { $t } = apps[index].config.globalProperties
      const actions = ['createListing', 'previousPage', 'nextPage', 'priceDetails', 'evaluationDetails']
      assert.deepEqual(actions.map(key => $t('btn.' + key)), locale === 'ko'
        ? ['아이템 등록', '이전 페이지', '다음 페이지', '가격 상세 보기', '거래 평가 보기']
        : ['List an item', 'Previous page', 'Next page', 'View price details', 'View trade ratings'])
      assert.equal($t('btn.helpFor', { topic: $t('filter.preset') }),
        locale === 'ko' ? '필터 프리셋 도움말' : 'Help with Filter Preset')
      assert.equal($t('btn.insertValue', { symbol: '{ x }' }),
        locale === 'ko' ? '수치 입력란 { x } 추가' : 'Insert value field { x }')
      const image = `/images/season/016/season_emblem_${locale}.webp?v=2`
      assert.ok(html[index].includes(image))
      assert.ok(contexts[index]._meta.headTags.includes(`href="${image}"`))
      assert.match(contexts[index]._meta.headTags, /rel="preload"[^>]*fetchpriority="high"/)
      const asset = await readFile(new URL(`../../dist/ssr/client${image}`, import.meta.url))
      assert.equal(asset.toString('ascii', 8, 12), 'WEBP')
    }
    assert.doesNotMatch(html[2], /class="bg-season"/)
    assert.doesNotMatch(contexts[2]._meta.headTags, /rel="preload"/)
    assert.match(contexts[0]._meta.htmlAttrs, /lang=["']?ko\b/)
    assert.match(contexts[1]._meta.htmlAttrs, /lang=["']?en\b/)
    assert.match(html[3], /<button[^>]*aria-label="지식"/)
    assert.doesNotMatch(html[3], /<button[^>]*aria-label="Expand"/)
    assert.equal(requests.length, 15)
  } finally {
    axios.defaults.adapter = previous
  }
})

test('non-list SSR leaves search enabled and labels the disabled filter guidance', async () => {
  const previous = axios.defaults.adapter
  const requests = []
  axios.defaults.adapter = async config => {
    requests.push(config.url)
    let data
    if (config.url === '/account/signed') data = {}
    else if (config.url === '/d4/account/storage') data = { ladder: true }
    else if (config.url === '/account/messages/unread') data = { unread: 0 }
    else if (config.url === '/d4/item') data = []
    else if (config.url === '/d4/item/1/related') data = { sellerItems: [], similarItems: [] }
    else throw new Error(`Unexpected live API request: ${config.url}`)
    return { data, status: 200, statusText: 'OK', headers: {}, config }
  }

  try {
    for (const path of ['/item/1', '/support', '/knowledge/runewords']) {
      await assert.rejects(createApp(contextFor(`/ko${path}`)), {
        redirectUrl: path,
        redirectHttpStatusCode: 301
      })
    }
    for (const [prefix, messages] of [['', koMessages], ['/en', enMessages]]) {
      for (const [page, dark] of [['/item/1', true], ['/support', false], ['/knowledge/runewords', true]]) {
        const context = contextFor(prefix + page, `d4.dark=${dark}`)
        const app = await createApp(context)
        const html = await renderToString(app, context)
        await context.finish()

        assert.equal(app.config.globalProperties.$q.dark.isActive, dark)
        const search = html.match(/<input\b[^>]*\bid="header-item-search"[^>]*>/)?.[0]
        assert.ok(search)
        assert.match(search, /enterkeyhint="search"/)
        assert.doesNotMatch(search, /\sdisabled(?:\s|=|>)/)
        const { filterLabel, filters, openFilters } = messages.tradeGuidance
        const filterButton = html.match(new RegExp(`<button[^>]*aria-label="${openFilters}"[^>]*>`))?.[0]
        assert.ok(filterButton)
        assert.match(filterButton, /\sdisabled(?:\s|=|>)/)
        const hints = html.match(/<button\b[^>]*\bdisabled-control-hint\b[^>]*>/g) || []
        assert.equal(hints.length, 2)
        for (const hint of hints) {
          assert.match(hint, new RegExp(`aria-label="${filterLabel}"`))
          assert.doesNotMatch(hint, /\s(?:href|disabled)[\s=>]/)
        }
        assert.ok(!html.includes(filters), 'the tooltip stays closed on initial render')

        const { $router, $pinia } = app.config.globalProperties
        const { item, global } = $pinia.state.value
        Object.assign(item.filter, { name: 'test item', quality: ['unique'], request: 5 })
        const savedFilter = JSON.stringify(item.filter)
        const savedAdKey = global.reloadAdKey
        await $router.push(prefix || '/')
        assert.equal($router.currentRoute.value.name, 'tradeList')
        assert.equal(global.reloadAdKey, savedAdKey + 1)
        await $router.push(`${prefix || '/'}?page=2`)
        assert.equal(global.reloadAdKey, savedAdKey + 1)
        assert.equal(JSON.stringify(item.filter), savedFilter)
      }
    }
    assert.ok(requests.includes('/d4/item'))
    assert.ok(requests.every(url => [
      '/account/signed', '/d4/account/storage', '/account/messages/unread', '/d4/item', '/d4/item/1/related'
    ].includes(url)))
  } finally {
    axios.defaults.adapter = previous
  }
})
