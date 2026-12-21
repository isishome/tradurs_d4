import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readCatalog } from '../../../query/d4/docs/verification/affix-audit/catalog.mjs'
import { conditionalLines, matchProperties, matchTooltip } from './.generated/matcher.mjs'

const catalog = await readCatalog()
function match(lines, language = 'ko', options = {}) {
  return matchTooltip({
    standard: catalog.filter(r => r.language === language).map(r => ({ value: r.id, label: r.label })),
    target: lines, phase: language === 'ko' ? '가-힣' : 'a-z',
    cutoffDis: 3, cutoffSim: 0.6, layer: 10, ...options
  })
}

const label = (id, language, value) =>
  catalog.find(r => r.id === id && r.language === language).label.replace('{x}', value)

for (const [id, effect, headings] of [
  [121, '하수인공격력+8%[][7-10]%', ['바퇴마의결여다니는손길:', '바토마의결어다니는손길:', '학토마의결여다니는손길:']],
  [66, '물리피해+7%[][7-10]%', ['다도마의절어타니는손질:', '다털마의걸어다니는손질:', '다도마의결어타니는손질:']]
]) {
  test(`Horadric OCR keeps ordinary ${id} and Starlight, skipping only the conditional roll`, () => {
    const ordinary = label(id, 'ko', '12')
    const aspect = label(2048, 'ko', '25 [20 - 30]')
    for (const heading of ['라트마의 걸어다니는 손길:', ...headings]) {
      const result = match([ordinary, heading, effect, aspect, '빈 홈'])
      assert.deepEqual(result.map(r => [r.id, r.index, ...r.values.returnValues]),
        [[id, 0, 12], [2048, 3, 25], [1, 4]], heading)
      assert.deepEqual(result[1].values.returnRangeValues, [{ min: 20, max: 30 }])
    }
  })
}

test('set headings and conditional rolls stay together across OCR line breaks in both languages', () => {
  for (const language of ['ko', 'en']) {
    const ko = language === 'ko'
    const title = ko ? '라트마의 걸어다니는 손길' : "Rathma's Waking Touch"
    const effect = ko ? '물리 피해 +9.5%[x]' : '+9.5%[x] Physical Damage'
    const range = '[6 - 12]%'
    const aspect = label(2048, language, '25 [20 - 30]')
    for (const lines of [
      [title, effect, range], [title + ': ' + effect, range],
      [title + ':', ko ? '물리 피해' : '+9.5%[x]', ko ? '+9.5%[x]' : 'Physical Damage', range],
      [title + ':', ko ? '물리 피해 +9.5%[x][6-' : '+9.5%[x][6-', ko ? '12]%' : '12]% Physical Damage']
    ]) {
      assert.deepEqual(conditionalLines({ target: [...lines, aspect], setNames: [title] }),
        lines.map((_, i) => i), lines.join('/'))
      const result = match([...lines, aspect], language)
      assert.deepEqual(result.map(r => [r.id, r.index, ...r.values.returnValues]), [[2048, lines.length, 25]], lines.join('/'))
      assert.deepEqual(result[0].values.returnRangeValues, [{ min: 20, max: 30 }])
    }
  }
})

test('ordinary rolls and fixed set count are independent of a cropped Horadric effect', () => {
  for (const language of ['ko', 'en']) {
    const ko = language === 'ko'
    const ordinary = [1149, 121, 66].map(id => label(id, language, '12'))
    const physical = ko ? '물리 피해 +7%[x] [7 - 10]%' : '+7%[x] [7 - 10]% Physical Damage'
    const minion = ko ? '하수인 공격력 +8%[x] [7 - 10]%' : '+8%[x] [7 - 10]% Minion Damage'
    const aspect = label(2048, language, '25 [20 - 30]')
    for (const effect of [physical, minion]) {
      const result = match([...ordinary, effect, aspect], language, { horadric: true })
      assert.deepEqual(result.map(r => [r.id, ...r.values.returnValues]), [[1149], [121, 12], [66, 12], [2048, 25]])
    }
    // With no heading or gear evidence, an isolated multiplier cannot identify the source.
    assert.equal(match([physical], language)[0].id, 66)
    assert.equal(match([ko ? '각인:' : 'Imprinted:', ordinary[2]], language)[0].id, 66)
    const skill = label(993, language, '15')
    assert.deepEqual(match([skill, aspect], language, { horadric: true }).map(r => r.id), [993, 2048])
    const cropped = [ko ? '어다니는 손길:' : 'Waking Touch:', physical.replace('[x]', ''), skill]
    assert.deepEqual(conditionalLines({ target: cropped, horadric: true }), [0, 1])
  }
})

test('the review and both matching passes share line boundaries, even inside a potential match', () => {
  const target = ['방어도 798', '최대', '라트마의 걸어다니는 손길:', '물리 피해 +7%[x]', '[7 - 10]%', '생명력 +1404', '빈 홈']
  const standard = [{ value: 15, label: '방어도 {x}' }, { value: 16, label: '물리 피해 +{x}%' }]
  const propertyAffixes = [
    { value: 1, label: '빈 홈' }, { value: 66, label: '물리 피해 +{x}%' },
    { value: 105, label: '최대 생명력 +{x}' },
    { value: 9999, label: '최대 라트마의 걸어다니는 손길 물리 피해 +{x}%' }
  ]
  const params = { standard, target, propertyAffixes, phase: '가-힣', cutoffSim: 0.6, cutoffDis: 3, layer: 10 }
  const excluded = conditionalLines(params)
  assert.deepEqual(excluded, [2, 3, 4])
  assert.deepEqual(matchProperties(params).map(r => r.id), [15])
  assert.deepEqual(matchTooltip({ ...params, standard: propertyAffixes, excluded: [0, ...excluded] })
    .map(r => r.id), [1])
})

test('a wrapped English set effect ends before the next ordinary roll and aspect', () => {
  const target = ['Applied Alchemy:', '13% [8 - 13]% to Spawn Stun', 'Grenades after Casting Non-Trap',
    'skills.', '+12% Physical Damage', label(2048, 'en', '25 [20 - 30]')]
  const setNames = ['Applied Alchemy']
  assert.deepEqual(conditionalLines({ target, setNames }), [0, 1, 2, 3])
  assert.deepEqual(conditionalLines({ target: [...target.slice(0, 2), 'Empty Socket'], setNames }), [0, 1])
  assert.deepEqual(match(target, 'en', { setNames }).map(r => [r.id, ...r.values.returnValues]),
    [[66, 12], [2048, 25]])
})

test('torch aliases and extra charm sentences are never treated as conditional rolls', () => {
  const extra = '고유 부적을 추가로 1개 장착할 수 있습니다.'
  for (const [name, id] of [['흐릿해지는 칼날의 법도', 1156], ['이름 없는 자의 의례', 1171], ['케인의 날뛰는 번개', null]]) {
    const count = name + ' 세트 개수가 +1 추가됩니다.'
    const ordinary = '물리 피해 +7%'
    const separate = match([count, extra, ordinary])
    assert.deepEqual(separate.map(r => [r.id, ...r.values.returnValues]), id ? [[id], [66, 7]] : [[66, 7]])
    const target = [count + ' ' + extra, ordinary]
    assert.deepEqual(conditionalLines({ target, setNames: [name], horadric: true }), [])
    const joined = match(target)
    assert.deepEqual(joined.at(-1).values.returnValues, [7])
    assert.ok(joined.every(r => r.id === 66 || (r.id === id && !r.values.returnValues.length)))
  }
})

test('Wrath per ten kills is a normal affix; ten never becomes the resource roll', () => {
  for (const [language, text, amount] of [
    ['ko', '처치 10회당 진노 1', 1],
    ['ko', '처치 10회당 진노 +2 [1 - 2]', 2],
    ['en', '+1 Wrath every 10 Kills', 1],
    ['en', '+2 [1 - 2] Wrath every 10 Kills', 2]
  ]) {
    const result = match([text], language)
    assert.equal(result.length, 1)
    assert.equal(result[0].id, 1132)
    assert.deepEqual(result[0].values.returnValues, [amount])
    assert.equal(catalog.find(r => r.id === 1132 && r.language === language).type, 'standard')
  }
})

test('Abaddon set-count effect matches wrapped text without inventing a variable roll', () => {
  for (const [language, lines] of [
    ['ko', ['아바돈의 살점 세트 개수가 +1 추가', '됩니다.']],
    ['en', ['+1 Set count to Flesh of Abaddon']]
  ]) {
    const result = match(lines, language)
    assert.equal(result.length, 1)
    assert.equal(result[0].id, 1133)
    assert.deepEqual(result[0].values.returnValues, [])
    assert.deepEqual(result[0].values.returnRangeValues, [])
  }
  assert.ok(!match(['아바돈의 마귀 +1']).some(r => r.id === 1133))
})

test('requested-affix patch contains both canonical languages and only dictionary writes', async () => {
  const sql = await readFile(new URL('../../../query/d4/season/15/requested_affixes_20260927.sql', import.meta.url), 'utf8')
  const rows = catalog.filter(r => [1132, 1133].includes(r.id))
  assert.equal(rows.length, 4)
  for (const row of rows) {
    assert.equal(row.placeholders, row.id === 1132 ? 1 : 0)
    assert.ok(sql.includes(`(${row.id}, '${row.label.replaceAll("'", "''")}', '${row.language}')`))
  }
  assert.equal([...sql.matchAll(/ON DUPLICATE KEY UPDATE/g)].length, 2)
  assert.match(sql, /SIGNAL SQLSTATE/)
  assert.doesNotMatch(sql, /\b(?:DROP|DELETE|TRUNCATE|ALTER|item_affixes|item_affix_values)\b/i)
})

test('Hellfire Torch set-count lines match their own set ID in both languages (task036)', async () => {
  const setCount = catalog.filter(r => r.type === 'standard' && (r.id === 1133 || (r.id >= 1136 && r.id <= 1172)))
  assert.equal(setCount.length, 76)
  for (const row of setCount) {
    assert.equal(row.placeholders, 0)
    const lines = row.language === 'ko'
      ? [row.label.replace(' 추가됩니다.', ''), '추가됩니다.'].map(s => s.replaceAll(' ', ''))
      : [row.label]
    const result = match(lines, row.language)
    assert.equal(result.length, 1, `${row.id} ${row.language}`)
    assert.equal(result[0].id, row.id, `${row.label} matched ${result[0].id}`)
    assert.deepEqual(result[0].values.returnValues, [])
  }
  assert.equal(catalog.find(r => r.id === 1137 && r.language === 'ko').label, '광전사의 도가니 세트 개수가 +1 추가됩니다.')
  const sql = await readFile(new URL('../../../query/d4/season/15/requested_affixes_20261104.sql', import.meta.url), 'utf8')
  for (const row of setCount.filter(r => r.id !== 1133)) {
    assert.ok(sql.includes(`(${row.id}, '${row.label.replaceAll("'", "''")}', '${row.language}')`), `${row.id} ${row.language}`)
  }
  assert.match(sql, /SIGNAL SQLSTATE/)
  assert.doesNotMatch(sql, /\b(?:DROP TABLE|DELETE|TRUNCATE|ALTER|INSERT INTO item_affixes|item_affix_values)\b/i)
})

test('set count and aspect lines from listings 265739 and 265598 keep separate values', () => {
  const ko = '탈 라샤의 삼중 길 세트 개수가 +1 추가됩니다.'
  const en = "+1 Set count to Tal Rasha's Threefold Way"
  for (const [language, count, aspect, id, amount, min, max] of [
    ['ko', ko, '감전 기술이 주는 피해가 160 [120 - 180] %[x] 증가하지만, 이 효과는 이후 적을 적중할 때마다 10%씩 감소합니다.', 2015, 160, 120, 180],
    ['en', en, 'Your Shock Skills deal 160 [120 - 180] %[x] increased damage, but this bonus is reduced by 10% per subsequent hit.', 2015, 160, 120, 180],
    ['ko', ko, '저지 불가 상태인 동안과 그 후 4초 동안, 이동 속도가 26.3 %[x] 증가하고 방해받지 않는 상태가 됩니다.', 2095, 26.3, 0, 0],
    ['en', en, 'While Unstoppable and for 4 seconds after, you gain 26.3 %[x] increased Movement Speed and are Unhindered.', 2095, 26.3, 0, 0]
  ]) {
    const result = match([count, aspect], language)
    assert.deepEqual(result.map(r => r.id), [1162, id])
    assert.deepEqual(result[0].values, { returnValues: [], returnRangeValues: [] })
    assert.deepEqual(result[1].values, {
      returnValues: [amount], returnRangeValues: [{ min, max }]
    })
  }
})

test('iconic unique powers and DoT duration resolve to their own IDs (query task-csj-042)', () => {
  for (const [language, lines, id, values] of [
    ['ko', ['지속 피해 지속시간 +44% [30 - 50]%'], 1173, [44]],
    ['en', ['+44% Damage Over Time Duration'], 1173, [44]],
    ['ko', ['모든 기술 등급을 +6 획득합니다.'], 4009, []],
    ['en', ['Gain +6 Rank to all Skills.'], 4009, []],
    ['ko', ['극대화 피해가 120%[x] [100 - 140]% 증가', '합니다.'], 4006, [120]],
    ['ko', ['2초마다 근처의 적에게 무작위로 표식을', '찍습니다. 표식이 찍힌 적은 취약해지고,',
      '해당 적에 대한 공격이 확정적으로 극대화', '적중합니다. 표식이 찍힌 적을 5번 적중시키', '면 표식이 사라집니다.'], 4015, [5]]
  ]) {
    const result = match(lines, language)
    assert.equal(result.length, 1, `${language} ${lines[0]}`)
    assert.equal(result[0].id, id)
    assert.deepEqual(result[0].values.returnValues, values)
  }
})
