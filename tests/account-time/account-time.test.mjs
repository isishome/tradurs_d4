import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createPinia, setActivePinia } from 'pinia'

await build({
  stdin: { contents: `
    export * from 'src/utils/date-time'
    export { useAccountStore } from 'src/stores/account-store'
    export { default as boot, api } from 'src/boot/axios'
    export { i18n } from 'src/boot/i18n'
    export { Notify } from 'quasar'
  `, resolveDir: process.cwd() },
  alias: { src: process.cwd() + '/src', stores: process.cwd() + '/src/stores' },
  define: { 'import.meta.env.QUASAR_SERVER': 'false', 'import.meta.env.VITE_APP_BACKEND': '"/mock"' },
  platform: 'node', bundle: true, format: 'esm', outfile: 'tests/account-time/.generated/account.mjs',
  external: ['pinia', 'vue', 'axios', 'vue-i18n'],
  plugins: [{
    name: 'account-stubs',
    setup(b) {
      const stubs = {
        '#q-app': 'export const defineBoot = fn => fn',
        quasar: 'export const LocalStorage = {}, Notify = { create(value) { this.last = value } }',
        i18n: `import { createI18n } from 'vue-i18n'
          import { messages } from 'src/i18n'
          export const i18n = createI18n({ locale: 'ko', legacy: false, messages })`
      }
      b.onResolve({ filter: /^(#q-app|quasar|\.\/i18n|src\/boot\/i18n)$/ }, ({ path }) =>
        ({ path: path.endsWith('/i18n') ? 'i18n' : path, namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path }) =>
        ({ contents: stubs[path], resolveDir: process.cwd() }))
    }
  }]
})

const account = await import('./.generated/account.mjs')
const originalZone = process.env.TZ
test.afterEach(() => {
  if (originalZone === undefined) delete process.env.TZ
  else process.env.TZ = originalZone
})

test('local date formatting follows the viewer time zone and DST independently of language', () => {
  const instant = '2026-12-14T15:00:01Z'
  process.env.TZ = 'Asia/Seoul'
  assert.match(account.localDateTime(instant, 'en'), /Dec 15, 2026.*12:00/)
  process.env.TZ = 'America/Los_Angeles'
  assert.match(account.localDateTime(instant, 'ko'), /12월 14일.*7:00/)
  assert.match(account.localDateTime(instant, 'en'), /Dec 14, 2026.*7:00/)
  assert.match(account.localDateTime('2026-07-14T15:00:01Z', 'en'), /Jul 14, 2026.*8:00/)
})

test('three local month labels never skip February or duplicate March on month end', () => {
  process.env.TZ = 'Asia/Seoul'
  const options = account.localHistoryMonths(new Date('2024-03-31T14:59:59Z'))
  assert.deepEqual(options.map(o => o.label), ['2024-03', '2024-02', '2024-01'])
  assert.equal(options[1].fromUtc, '2024-01-31T15:00:00.000Z')
  assert.equal(options[1].untilUtc, options[0].fromUtc)
  assert.equal(account.localHistoryMonths(new Date('2026-12-31T15:00:00Z'))[0].label, '2027-01')
})

test('more history uses the same local calendar range across DST and includes the next cursor', async () => {
  process.env.TZ = 'America/Los_Angeles'
  const month = account.localHistoryMonths(new Date('2026-04-05T00:00:00Z'))[1]
  setActivePinia(createPinia())
  const store = account.useAccountStore()
  const calls = []
  store.$api = { post: async (path, body) => {
    calls.push({ path, body })
    return { data: Array.from({ length: body.rows + 1 }, (_, index) => ({ historyId: 100 - index })) }
  } }
  assert.equal((await store.getHistory('diablo4', 'item', month)).length, 20)
  await store.getHistory('diablo4', 'item', month)
  assert.equal(calls[0].body.nextHistoryId, null)
  assert.deepEqual(calls[1], { path: '/history/diablo4/item', body: {
    rows: 20, period: 1, nextHistoryId: 80, timeZone: 'America/Los_Angeles',
    fromUtc: '2026-03-01T08:00:00.000Z', untilUtc: '2026-04-01T07:00:00.000Z'
  } })
})

test('D4 error interceptor localizes suspensions but preserves other captions', async () => {
  account.boot({ app: { provide() {}, config: { globalProperties: {} } }, store: createPinia() })
  const notify = async (payload) => {
    const adapter = async () => { throw { response: { status: 400, data: payload } } }
    await assert.rejects(account.api.get('/mock', { adapter }))
    return account.Notify.last.caption
  }
  const suspended = { body: 'restricted', suspendedUntil: '2026-12-14T15:05:06.000Z', caption: 'fallback' }
  process.env.TZ = 'Asia/Seoul'
  account.i18n.global.locale.value = 'en'
  assert.match(await notify(suspended), /Suspension ends Dec 15, 2026.*12:05:06/)
  account.i18n.global.locale.value = 'ko'
  process.env.TZ = 'America/Los_Angeles'
  assert.match(await notify(suspended), /정지 해제 예정.*12월 14일.*7(?:시 0?5분 0?6초|:05:06)/)
  assert.equal(await notify({ body: 'other', caption: 'keep' }), 'keep')
  assert.equal(await notify({ ...suspended, suspendedUntil: 'bad' }), 'fallback')
  assert.equal(await notify('plain message'), '')
})
