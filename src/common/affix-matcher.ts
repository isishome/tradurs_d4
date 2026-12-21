import stringComparison from 'string-comparison'
import type { ILabel, MinMax } from 'src/stores/item-store'

type TooltipContext = {
  target: string[]
  horadric?: boolean
  setNames?: string[]
}
export type CompareParams = TooltipContext & {
  standard: ILabel[]
  cutoffSim: number
  cutoffDis: number
  layer: number
  phase: string
  // When supplied, classify the leading implicit block against rolled affixes.
  propertyAffixes?: ILabel[]
  // Keep original line numbers through both passes, including omitted rolls.
  excluded?: number[]
}
export type ResultValue = { returnValues: number[]; returnRangeValues: MinMax[] }
export type Result = {
  id: number; label: string; index: number; len: number; values: ResultValue
}

export function normalizeTooltip(text: string) {
  return text.normalize('NFKC').replace(/[−–—]/g, '-')
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '')
    .replace(/[\[]{2,}/g, '[').replace(/[\]]{2,}/g, ']')
}

function simplify(text: string, phase: string) {
  return normalizeTooltip(text).replace(/\{x\}/gi, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(new RegExp(`[^${phase}]`, 'gi'), '').toLowerCase()
    // Equivalent tooltip wording, not guesses at numeric OCR errors.
    .replace(/^처치시주자원생성$/, '처치시주자원')
    .replace(/^ranksofthe(.+)passive$/, 'to$1')
    .replace(/^모든원소저항$/, '모든저항')
    .replace(/^저항(화염|냉기|번개|독|암흑)$/, '$1저항')
    // Recognize Korean Judgment of Auriel cards that still show the mistranslated duration.
    .replace(/(이보너스는정의의중재자가)착지하고초후에(배로증가합니다)$/, '$1착지한후초동안$2')
    .replace(
      /^행운의적중최대확률로초(?:간|동안|에걸쳐)중독피해(?:를)?(?:줌|줍니다)?$/,
      '행운의적중최대확률로초에걸쳐중독피해를줌'
    )
}

// Consume literals and placeholders in order, even when their values coincide.
export function parseValues(standard: string, target: string): ResultValue {
  let source = normalizeTooltip(target).replace(/\([^)]*\)/g, '')
  if (/\[\{x\}\s*-\s*\{x\}\]/i.test(standard)) {
    source = source.replace(/\[\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\]/g, '$1 $2')
  }
  const ranges: MinMax[] = []
  const tokens: { value: number; range: MinMax }[] = []
  const pattern = /\[\s*([+-]?\d+(?:\.\d+)?)\s*(?:-\s*([+-]?\d+(?:\.\d+)?))?\s*\]|[+-]?\d+(?:\.\d+)?/g
  for (const match of source.matchAll(pattern)) {
    if (match[1] !== undefined) {
      if (tokens.length) tokens[tokens.length - 1].range = {
        min: Number(match[1]), max: Number(match[2] ?? match[1])
      }
    } else tokens.push({ value: Number(match[0]), range: { min: 0, max: 0 } })
  }
  const values: number[] = []
  let index = 0
  for (const part of normalizeTooltip(standard).match(/\{x\}|\d+(?:\.\d+)?/gi) ?? []) {
    if (part.toLowerCase() === '{x}') {
      const token = tokens[index++]
      values.push(token?.value ?? 0)
      ranges.push(token?.range ?? { min: 0, max: 0 })
    } else if (tokens[index]?.value === Number(part)) index++
  }
  return { returnValues: values, returnRangeValues: ranges }
}

// A short roll can wrap between its label, value, multiplier and range.
// Stop at a complete roll rather than pulling in another affix or aspect.
function readRoll(lines: string[], start: number, first: string) {
  let end = start
  let text = first
  if (/^[가-힣]+$/.test(text) && /^\+?\d[\d.]*%/.test(lines[end + 1])) text += lines[++end]
  while (end + 1 < lines.length && end < start + 4) {
    const next = lines[end + 1]
    const range = /^\[(?:\d|x?\])/i.test(next) ||
      (text.lastIndexOf('[') > text.lastIndexOf(']') && /^\d[\d.]*\]/.test(next))
    const englishLabel = /^\+?\d[\d.]*%[\[\]x\d.%-]*$/i.test(text) && /^[a-z]+$/i.test(next)
    if (!range && !englishLabel) break
    text += lines[++end]
  }
  const stat = text.replace(/\[x?\]|\[[\d.-]+\]%?/gi, '')
  const amount = stat.match(/^(?:([가-힣]+)\+?\d+(?:\.\d+)?%|\+?\d+(?:\.\d+)?%([a-z]+))$/i)
  if (!amount) return
  return { end, label: amount[1] ?? amount[2], multiplier: /%\[x?\]/i.test(text) }
}

// A conditional roll cannot be stored as an unconditional affix. Locate its
// source lines before simplify() removes the multiplier and matching restarts.
export function conditionalLines({ target, horadric, setNames = [] }: TooltipContext): number[] {
  const lines = target.map(line => normalizeTooltip(line).replace(/\s/g, ''))
  const nameKey = (name: string) => name.replace(/[^가-힣a-z]/gi, '').toLowerCase()
  const names = new Set(setNames.map(nameKey))
  // The photographed heading differs from the Korean set-count translation.
  names.add('라트마의걸어다니는손길')
  const excluded: number[] = []
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const colon = line.indexOf(':')
    const heading = colon < 0 ? line : line.slice(0, colon)
    const knownTitle = /^[가-힣a-z'’-]+$/i.test(heading) && names.has(nameKey(heading))
    const possibleTitle = colon >= 0 && /^[가-힣a-z'’-]{4,}$/i.test(heading) &&
      !/^(?:각인|행운의적중|imprinted|luckyhit)$/i.test(heading)
    if (!knownTitle && !possibleTitle && !horadric) continue

    const inline = knownTitle || possibleTitle ? line.slice(heading.length + 1) : line
    const start = inline ? index : index + 1
    const effect = inline || lines[start]
    if (!effect) continue
    let end = start
    if (knownTitle && /^\d[\d.]*%(?:\[[\d.-]+\]%?)?to[a-z]/i.test(effect)) {
      // Extend the chance effect only through a complete sentence. A clipped
      // tooltip may put a separate socket or a nonnumeric affix after it.
      for (let i = start + 1; i < lines.length && !lines[i - 1].endsWith('.'); i++) {
        if (!/^[a-z-]+\.?$/i.test(lines[i]) || /^(EmptySocket|Indestructible)$/i.test(lines[i])) break
        if (lines[i].endsWith('.')) {
          end = i
          break
        }
      }
    } else {
      const roll = readRoll(lines, start, effect)
      if (!roll) continue
      // A cropped or misread heading needs independent evidence. Other
      // multipliers such as Occult Skill Damage are ordinary affixes too.
      if (!knownTitle) {
        if (!/^(하수인공격력|물리피해|miniondamage|physicaldamage)$/i.test(roll.label)) continue
        if (!roll.multiplier && !(horadric && possibleTitle)) continue
      }
      end = roll.end
    }
    for (let i = index; i <= end; i++) excluded.push(i)
    index = end
  }
  return excluded
}

function excludedLines(params: CompareParams) {
  if (params.excluded) return params.excluded
  // Standalone matching may only have the affix dictionary, without set groups.
  if (params.setNames) return conditionalLines(params)
  const setNames: string[] = []
  for (const { label } of params.propertyAffixes ?? params.standard) {
    const match = label.match(/^(.+) 세트 개수가 \+1 |^\+1 Set count to (.+)$/i)
    if (match) setNames.push(match[1] ?? match[2])
  }
  return conditionalLines({ ...params, setNames })
}

export function matchTooltip(params: CompareParams): Result[] {
  const { target, standard, phase, layer, cutoffSim, cutoffDis } = params
  const excluded = new Set(excludedLines(params))
  const dictionary = standard.map(s => ({ ...s, simple: simplify(s.label, phase) }))
    .filter(s => s.simple)
  const result: Result[] = []
  for (let index = 0; index < target.length; index++) {
    if (excluded.has(index) || !simplify(target[index], phase)) continue
    let limit = 1
    while (limit < layer && index + limit < target.length && !excluded.has(index + limit)) limit++
    const windows = Array.from({ length: limit }, (_, offset) => {
      const text = target.slice(index, index + offset + 1).join(' ')
      const numericText = normalizeTooltip(text).replace(/\[[^\]]*\]|\([^)]*\)/g, '')
      return { text, simple: simplify(text, phase), numericText,
        actualNumbers: numericText.match(/\d+(?:\.\d+)?/g)?.length ?? 0 }
    })
    const candidates: (Result & { rate: number; distance: number })[] = []
    for (const entry of dictionary) {
      const allowedDistance = Math.min(cutoffDis, Math.floor(entry.simple.length * 0.3))
      for (let len = 1; len <= windows.length; len++) {
        const { text, simple, numericText, actualNumbers } = windows[len - 1]
        if (simple.length > entry.simple.length + cutoffDis) break
        if (Math.abs(simple.length - entry.simple.length) > allowedDistance) continue
        const distance = stringComparison.levenshtein.distance(simple, entry.simple)
        const rate = 1 - distance / Math.max(simple.length, entry.simple.length)
        const expectedNumbers = normalizeTooltip(entry.label).match(/\{x\}|\d+(?:\.\d+)?/gi)?.length ?? 0
        const numberCount = /\[\{x\}\s*-\s*\{x\}\]/i.test(entry.label)
          ? normalizeTooltip(text).match(/\d+(?:\.\d+)?/g)?.length ?? 0 : actualNumbers
        const unitMatches = !entry.label.includes('{x}') || /%/.test(numericText) === /%/.test(entry.label)
        const fixedNumbersMatch = entry.label.includes('{x}') ||
          JSON.stringify(normalizeTooltip(entry.label).match(/\d+(?:\.\d+)?/g) ?? []) ===
          JSON.stringify(numericText.match(/\d+(?:\.\d+)?/g) ?? [])
        // Short labels need a tighter bound than long unique descriptions.
        if (distance <= allowedDistance && rate >= cutoffSim && numberCount >= expectedNumbers && unitMatches && fixedNumbersMatch) candidates.push({
          id: Number(entry.value), label: entry.label, index, len,
          values: parseValues(entry.label, text), rate, distance
        })
      }
    }
    candidates.sort((a, b) => b.rate - a.rate || a.distance - b.distance || a.len - b.len)
    const best = candidates[0]
    if (!best) continue
    const tied = candidates.filter(c => c.rate === best.rate && c.distance === best.distance && c.len === best.len)
    const hasPercent = /%/.test(target.slice(index, index + best.len).join(' '))
    const chosen = tied.find(c => /%/.test(c.label) === hasPercent) ?? best
    let len = chosen.len
    let text = target.slice(index, index + len).join(' ')
    const next = target[index + len]
    // A separately detected roll range belongs to this affix, not the next one.
    if (!excluded.has(index + len) && next && !simplify(next, phase) &&
      (/^\s*\[\s*\d/.test(next) || (text.lastIndexOf('[') > text.lastIndexOf(']') && /^\s*\d.*\]/.test(next)))) {
      text += ` ${next}`
      len++
    }
    result.push({ id: chosen.id, label: chosen.label, index, len, values: parseValues(chosen.label, text) })
    index += len - 1
  }
  return result
}

// Both dictionaries may contain the same words (Armor, resistance, weapon implicits).
// Preserve modifier signs and tooltip order instead of assigning every matching line
// to the first dictionary. No item names, item IDs, or expected roll values are used.
export function matchProperties(params: CompareParams): Result[] {
  const excluded = excludedLines(params)
  const properties = matchTooltip({ ...params, excluded })
  const affixes = matchTooltip({ ...params, excluded, standard: params.propertyAffixes ?? [], layer: 10 })
  const selected: Result[] = []
  const used = new Set<number>()
  const textOf = (match: Result) => params.target.slice(match.index, match.index + match.len).join(' ')
  const hasBonus = (text: string) => /\+\s*(?:\{x\}|\d)/i.test(
    normalizeTooltip(text).replace(/\([^)]*\)|\[[^\]]*\]/g, '')
  )
  const score = (match: Result) => {
    const actual = simplify(textOf(match), params.phase)
    const expected = simplify(match.label, params.phase)
    return 1 - stringComparison.levenshtein.distance(actual, expected) / Math.max(actual.length, expected.length)
  }
  for (let index = 0; index < params.target.length; index++) {
    if (excluded.includes(index)) break
    const property = properties.find(p => p.index === index)
    const affix = affixes.find(a => a.index === index)
    if (!property) {
      // Once rolled affixes begin, later matching labels are no longer implicits.
      if (affix) break
      continue
    }
    if (used.has(property.id)) break
    // Parenthesized comparison bonuses are removed by hasBonus; they do not turn
    // a base stat into a rolled bonus. Implicits that contain + remain supported.
    if (hasBonus(textOf(property)) && !hasBonus(property.label)) break
    if (affix && score(affix) > score(property)) break
    selected.push(property)
    used.add(property.id)
    index += property.len - 1
  }
  return selected
}
