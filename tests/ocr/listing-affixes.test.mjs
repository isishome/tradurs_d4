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

async function renderRow(language, affixId, values, ranges = []) {
  const row = catalog.find(r => r.id === affixId && r.language === language)
  assert.ok(row, `${language} affix ${affixId}`)
  const affixValues = values.map((value, i) => {
    const [min, max] = ranges[i] ?? [0, 0]
    return { value, min, max }
  })
  const data = { affixId, affixValues }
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

test('Rathma keeps three independent rolls and only conditions the Minion bonuses on Army of the Dead', async () => {
  // Manually entered affixes, separate from the set description. Ranges are synthetic.
  for (const language of ['ko', 'en']) {
    const ko = language === 'ko'
    const five = await renderRow(language, 5099, [200, 100, 25], [[190, 210], [90, 110], [20, 30]])
    assert.deepEqual(five.figures, ['200', '100', '25'])
    assert.equal(five.text, ko
      ? '소환공격력을200[190-210]%[x]획득합니다.망자의군대가활성화된동안,하수인들이커지고생명력이100[90-110]%[x]증가하고공격속도를25[20-30]%[+]획득합니다.'
      : 'Gain200[190-210]%[x]Summoningdamage.WhileArmyoftheDeadisactive,yourMinionsarelarger,have100[90-110]%[x]increasedLife,andgain25[20-30]%[+]AttackSpeed.')
    const two = await renderRow(language, 5013, [60])
    assert.deepEqual(two.figures, ['60'])
    assert.match(two.text, ko
      ? /^소환공격력이60%\[x\].*하수인이직접피해.*0\.25초/
      : /^Gain60%\[x\]increasedSummoningdamage.*Minionsdealdirectdamage.*0\.25seconds/)
  }
})

test('Red Wolf Moon keeps the mark on Blood Hunt triggers and the 20-second threshold out of the roll', async () => {
  for (const language of ['ko', 'en']) {
    const ko = language === 'ko'
    const two = await renderRow(language, 5009, [60])
    assert.deepEqual(two.figures, ['60'])
    assert.match(two.text, ko
      ? /찍습니다\.늑대인간기술이60%\[x\]의보너스피해를줍니다\.징표가찍힌적을공격하면1초.*20%\[x\].*징표가찍힌적을처치하면.*2초/
      : /WerewolfSkillsdeal60%\[x\]bonusdamage\.Attackingamarkedenemy.*1secondofBloodHunt.*20%\[x\].*Killingamarkedenemy.*2seconds/)
    const five = await renderRow(language, 5095, [250])
    assert.deepEqual(five.figures, ['250'])
    assert.match(five.text, ko
      ? /^피사냥이20초를초과하면,10초.*시전속도가25%\[x\].*250%\[x\].*1초/
      : /^WhenBloodHuntexceeds20seconds,.*10seconds.*CastSpeedby25%\[x\].*250%\[x\].*1second/)
  }
})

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
