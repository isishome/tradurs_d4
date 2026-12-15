import type { LocationQuery, RouteLocationNormalized } from 'vue-router'
import { legacyRuneLabel, legacyRunewords } from 'src/data/legacy-runewords'
import { runeUpgradeRecipes } from 'src/data/legacy-rune-upgrades'

export const siteOrigin = 'https://d4.tradurs.com'

const supportSections = new Set([
  'basic', 'qna', 'join', 'register', 'trade', 'batch', 'greater', 'yolk',
  'telegram', 'allow'
])

type PageRoute = Pick<RouteLocationNormalized, 'name' | 'path' | 'params' | 'query' | 'hash'>

export function pageLocale(path: string): 'ko' | 'en' {
  return /^\/en(?:\/|$)/i.test(path) ? 'en' : 'ko'
}

export function supportSection(route: PageRoute) {
  const hashSection = route.hash.startsWith('#help-') ? route.hash.slice(6) : ''
  return supportSections.has(hashSection) ? hashSection : String(route.params.section || 'basic')
}

export function tradePage(query: LocationQuery): number {
  const value = query.page
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return 1
  const page = Number(value)
  return Number.isSafeInteger(page) && page > 1 ? page : 1
}

export function hasKnownPageParams(route: PageRoute): boolean {
  switch (route.name) {
    case 'support':
      return !route.params.section || supportSections.has(String(route.params.section))
    case 'knowledgeRuneword':
      return !route.params.runeword || legacyRunewords.some(({ key }) => key === route.params.runeword)
    case 'knowledgeRuneRecipe':
      return !route.params.recipe || runeUpgradeRecipes.some(({ key }) => key === route.params.recipe)
    default:
      return true
  }
}

export function knowledgeEntryTitle(route: PageRoute, lang: 'ko' | 'en'): string {
  if (route.name === 'knowledgeRuneword') {
    return legacyRunewords.find(({ key }) => key === route.params.runeword)?.name[lang] ?? ''
  }
  if (route.name === 'knowledgeRuneRecipe') {
    const recipe = runeUpgradeRecipes.find(({ key }) => key === route.params.recipe)
    if (recipe) return `${legacyRuneLabel(recipe.inputRune, lang)} → ${legacyRuneLabel(recipe.outputRune, lang)}`
  }
  return ''
}

export function publicPageUrls(route: PageRoute) {
  let path: string
  switch (route.name) {
    case 'tradeList': {
      const page = tradePage(route.query)
      const query = page > 1 ? `?page=${page}` : ''
      return { ko: `${siteOrigin}/${query}`, en: `${siteOrigin}/en${query}` }
    }
    case 'statistics':
    case 'awards':
    case 'support':
      path = `/${route.name}`
      break
    case 'itemInfo':
      path = `/item/${route.params.itemid}`
      break
    case 'knowledgeRuneword':
      path = route.params.runeword ? `/knowledge/runewords/${route.params.runeword}` : '/knowledge/runewords'
      break
    case 'knowledgeRuneRecipe':
      path = route.params.recipe ? `/knowledge/rune-recipes/${route.params.recipe}` : '/knowledge/rune-recipes'
      break
    default:
      return undefined
  }
  return { ko: `${siteOrigin}${path}`, en: `${siteOrigin}/en${path}` }
}
