import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createApp, markRaw } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { loadInitialTrade, useGlobalStore, useItemStore, resourceStatus } from './.generated/loaders.mjs'

const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const setup = api => {
  const pinia = createPinia()
  pinia.use(() => ({ $api: markRaw(api) }))
  createApp({}).use(pinia)
  setActivePinia(pinia)
  return { global: useGlobalStore(pinia), items: useItemStore(pinia) }
}

test('catalog initialization shares work and waits for every dictionary', async () => {
  const requests = new Map()
  const { global } = setup({ get(url) {
    assert.ok(!requests.has(url), `duplicate ${url}`)
    const request = deferred()
    requests.set(url, request)
    return request.promise
  } })
  const first = global.loadCatalog('ko')
  const second = global.loadCatalog('ko')
  await Promise.resolve()
  assert.equal(requests.size, 7)
  const entries = [...requests.entries()]
  for (const [url, request] of entries.slice(0, -1)) request.resolve({ data: url.endsWith('/base') ? {} : [] })
  await Promise.resolve()
  assert.equal(global.catalogReady, false)
  entries.at(-1)[1].resolve({ data: [] })
  await Promise.all([first, second])
  assert.equal(global.catalogReady, true)
  await global.loadCatalog('ko')
  assert.equal(requests.size, 7)
})

test('catalog failure does not mark a partial catalog ready or retry in flight', async () => {
  let calls = 0
  const { global } = setup({ get() { calls++; return Promise.reject(new Error('offline')) } })
  await assert.rejects(global.loadCatalog('ko'))
  assert.equal(global.catalogReady, false)
  assert.equal(global.catalogFailed, true)
  await assert.rejects(global.loadCatalog('ko'))
  assert.equal(calls, 7)
})

test('a dictionary rejection without an error value keeps the catalog unavailable', async () => {
  for (const endpoint of ['base', 'properties', 'affixes', 'restrictions', 'fixed-items', 'set-groups', 'evaluations']) {
    const { global } = setup({ get(url) {
      if (url.endsWith('/' + endpoint)) return Promise.reject()
      return Promise.resolve({ data: url.endsWith('/base') ? {} : [] })
    } })
    await assert.rejects(global.loadCatalog('ko'))
    assert.equal(global.catalogReady, false, endpoint)
    assert.equal(global.catalogFailed, true, endpoint)
  }
})

test('a listing with an empty raw name resolves to the loaded language dictionary', async () => {
  const listing = {
    name: '', itemType: 'consumables', itemTypeValue1: 'summoning', itemTypeValue2: 'test-material'
  }
  for (const [lang, label] of [['ko', '테스트 소환 재료'], ['en', 'Test Summoning Material']]) {
    const { global, items } = setup({ async get(url) {
      return { data: url.endsWith('/base') ? { summonings: [{ value: 'test-material', label }] } : [] }
    } })
    const findName = items.findItemName
    assert.equal(findName(listing), undefined)
    await global.loadCatalog(lang)
    assert.equal(findName(listing), label)
  }
})

test('a completed Eternal listing resolves the same legacy item in either catalog language', async () => {
  // The detail summary can receive the original name before the catalog loads.
  const listing = {
    itemId: '263074', statusCode: '001', ladder: false, hardcore: false,
    name: '레오릭의 왕관', fixedItemId: 326, quality: 'unique', itemTypeValue1: 'helm',
    affixes: [{ affixId: 3303, affixValues: [{ value: 47, min: 35, max: 50 }] }]
  }
  for (const [lang, label] of [['ko', '레오릭의 왕관'], ['en', "Leoric's Crown"]]) {
    const fixed = { value: 326, sort: 210, quality: 'unique', equipmentClass: 'helm', label }
    const { global, items } = setup({ async get(url) {
      if (url.endsWith('/fixed-items')) return { data: [fixed] }
      return { data: url.endsWith('/base') ? {} : [] }
    } })
    const original = structuredClone(listing)
    assert.equal(items.findItemName(listing), listing.name)
    await global.loadCatalog(lang)
    assert.equal(items.findItemName(listing), label)
    const item = items.findFixedItem(listing)
    assert.equal(item.sort, 210)
    const image = new URL(`../../public/images/items/fixed/${item.quality}-${item.sort}.webp`, import.meta.url)
    assert.equal(readFileSync(image).toString('ascii', 8, 12), 'WEBP')
    assert.equal(items.findFixedItem({ ...listing, itemTypeValue1: 'ring' }), undefined)
    assert.deepEqual(listing, original)
  }
})

test('catalog gates listing display while a pending recommendation does not', async () => {
  const catalog = deferred(), reward = deferred()
  let committed = false
  const result = loadInitialTrade(catalog.promise, Promise.resolve([{ itemId: 'list' }]), reward.promise)
    .then(value => { committed = true; return value })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(committed, false)
  catalog.resolve()
  const { items, recommendation } = await result
  assert.deepEqual(items, [{ itemId: 'list' }])
  reward.resolve([{ itemId: 'recommendation' }])
  assert.deepEqual(await recommendation, { itemId: 'recommendation' })
})

test('recommendation failure preserves listings; catalog/listing failure rejects', async () => {
  const result = await loadInitialTrade(Promise.resolve(), Promise.resolve([{ itemId: 'list' }]), Promise.reject('offline'))
  assert.deepEqual(result.items, [{ itemId: 'list' }])
  assert.equal(await result.recommendation, undefined)
  await assert.rejects(loadInitialTrade(Promise.reject(new Error('catalog')), Promise.resolve([]), Promise.resolve([])))
  await assert.rejects(loadInitialTrade(Promise.resolve(), Promise.reject(new Error('list')), Promise.resolve([])))
})

test('old listing response cannot overwrite the current pagination flags', async () => {
  const requests = []
  const { items } = setup({ post() { const request = deferred(); requests.push(request); return request.promise } })
  const older = items.getItems(1)
  const newer = items.getItems(2)
  requests[1].resolve({ data: Array.from({ length: 21 }, () => ({})) })
  assert.equal((await newer).length, 20)
  requests[0].resolve({ data: [] })
  await older
  assert.equal(items.itemPage.over, true)
  assert.equal(items.itemPage.more, true)
})

test('manifest routes match real Express paths with the installed Quasar URL resolver', () => {
  const require = createRequire(new URL('../../src-ssr/package.json', import.meta.url))
  const { Router } = require('express')
  const template = readFileSync(new URL('../../node_modules/@quasar/app-vite/templates/entry/ssr-prod-webserver.js', import.meta.url), 'utf8')
  const resolverSource = template.slice(template.indexOf('const multiSlashRE'), template.indexOf('const rootFolder'))
  assert.ok(resolverSource.includes('const resolveUrlPath'))
  for (const base of ['/', '/app/']) {
    const urlPath = new Function(resolverSource.replace('<%= quasarConf.build.publicPath %>', base) + '; return resolveUrlPath')()
    const router = Router()
    resourceStatus({ app: router, resolve: { urlPath } })
    for (const file of ['ai-catalog.json', '.well-known/ai-catalog.json']) {
      for (const method of ['GET', 'HEAD']) {
        let sent = false
        const response = {
          status(code) { assert.equal(code, 404); return this },
          type(type) { assert.equal(type, 'text/plain'); return this },
          send(body) { assert.equal(body, 'Not Found'); sent = true }
        }
        router.handle({ method, url: `${base}${file}?audit=1` }, response, () => {})
        assert.equal(sent, true, `${method} ${base}${file} fell through to SSR`)
      }
    }
    let fallthrough = false
    router.handle({ method: 'GET', url: `${base}ko` }, {}, () => { fallthrough = true })
    assert.equal(fallthrough, true, 'ordinary pages must reach the SSR renderer')
  }
})
