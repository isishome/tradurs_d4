import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { Quasar, QAvatar, QBtn, QIcon } from 'quasar'
import { createSSRApp } from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { readCatalog } from '../../../query/d4/docs/verification/affix-audit/catalog.mjs'

// Use the same bilingual dictionary as the matcher, then render the real listing row.
const catalog = await readCatalog()
const filename = fileURLToPath(new URL('../../src/components/D4Affix.vue', import.meta.url))
const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
const compiled = compileScript(descriptor, {
  id: 'listing-affix', inlineTemplate: true, templateOptions: { ssr: true }
})
await build({
  stdin: { contents: compiled.content, loader: 'ts', resolveDir: process.cwd() },
  alias: { src: fileURLToPath(new URL('../../src', import.meta.url)) },
  bundle: true, platform: 'node', format: 'esm', external: ['vue', 'quasar'],
  outfile: fileURLToPath(new URL('.generated/listing-affix.mjs', import.meta.url)),
  plugins: [{
    name: 'listing-store',
    setup(builder) {
      builder.onResolve({ filter: /^(stores\/item-store|src\/boot\/i18n)$/ },
        ({ path }) => ({ path, namespace: 'fixture' }))
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
        contents: path === 'stores/item-store'
          ? "import { inject } from 'vue'; export const useItemStore = () => inject('items')"
          : 'export const i18n = {}',
        resolveDir: process.cwd()
      }))
    }
  }]
})
const { default: Affix } = await import('./.generated/listing-affix.mjs')

async function renderRow(language, affixId, values) {
  const row = catalog.find(r => r.id === affixId && r.language === language)
  assert.ok(row, `${language} affix ${affixId}`)
  const data = { affixId, affixValues: values.map(value => ({ value, min: 0, max: 0 })) }
  const original = structuredClone(data)
  const app = createSSRApp(Affix, { data })
  app.provide('items', {
    findAffix: id => id === affixId ? { ...row, value: id } : undefined,
    filter: { affixes: [] }
  })
  app.use(Quasar, { components: { QAvatar, QBtn, QIcon } }, { req: { headers: {} }, res: {} })
  const html = await renderToString(app)
  assert.deepEqual(data, original)
  return {
    figures: Array.from(html.matchAll(/class="figure"[^>]*>([^<]*)</g), m => m[1]),
    text: html.replace(/<[^>]+>/g, '').replace(/\s/g, '').replaceAll('&#39;', "'")
  }
}

test('Wendigo keeps the first roll as seconds when the old second roll was damage', async () => {
  // 262678 predates the September 28 correction. 263926 has only the duration.
  for (const language of ['ko', 'en']) {
    for (const [values, seconds] of [[[0, 2], '?'], [[59], '59'], [[55, 2], '55']]) {
      const { figures, text } = await renderRow(language, 3201, values)
      assert.deepEqual(figures, [seconds])
      assert.ok(text.includes(language === 'ko' ? `최근${seconds}초` : `last${seconds}seconds`), text)
      assert.ok(text.includes(language === 'ko' ? '공격력이2%' : 'damageby2%'), text)
    }
  }
})

test('set counts stay fixed with missing or zero values and adjacent aspects keep their rolls', async () => {
  // Season 16 ring 265739 and amulet 265598 both use Tal Rasha's Threefold Way.
  for (const language of ['ko', 'en']) {
    const label = language === 'ko'
      ? '탈라샤의삼중길세트개수가+1추가됩니다.'
      : "+1SetcounttoTalRasha'sThreefoldWay"
    for (const values of [[], [0]]) {
      const { figures, text } = await renderRow(language, 1162, values)
      assert.deepEqual(figures, [])
      assert.equal(text, label)
    }
    for (const [id, value] of [[2015, 160], [2095, 26.3]]) {
      const { figures } = await renderRow(language, id, [value])
      assert.deepEqual(figures, [String(value)])
    }
  }
})

test('ordinary damage on 265745 remains separate from the Sescheron set count', async () => {
  for (const language of ['ko', 'en']) {
    const damage = await renderRow(language, 942, [9])
    assert.deepEqual(damage.figures, ['9'])
    assert.equal(damage.text, language === 'ko' ? '모든피해계수x9%' : 'x9%AllDamageMultiplier')
    const count = await renderRow(language, 1136, [])
    assert.deepEqual(count.figures, [])
    // The English +1 text uses "Secheron", unlike the set group (task 036).
    assert.equal(count.text, language === 'ko'
      ? '세체론의분노세트개수가+1추가됩니다.'
      : "+1SetcounttoSecheron'sFury")
  }
})
