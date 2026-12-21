<script lang="ts">
import { useStatisticsStore } from 'stores/statistics-store'

export default {
  async preFetch({ store, currentRoute, ssrContext }) {
    if (!ssrContext) return
    const stats = useStatisticsStore(store)
    await stats.load(currentRoute.query)
    if (stats.failed) ssrContext.res.statusCode = 503
  }
}
</script>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import D4Btn from 'components/UI/D4Btn.vue'
import D4Separator from 'components/D4Separator.vue'
import { useGlobalStore } from 'stores/global-store'
import { useItemStore } from 'stores/item-store'
import { checkSearchName } from 'src/common/item-name'
import { itemImgs } from 'src/common/items'
import { formatGoldCompact } from 'src/utils/price'
import { dailySeries, matchesProduct, statisticsFilters, summarize } from 'src/common/trade-statistics'

defineEmits<{ 'search-listings': [name: string] }>()
const { t, locale } = useI18n({ useScope: 'global' })
const route = useRoute()
const router = useRouter()
const gs = useGlobalStore()
const catalog = useItemStore()
const stats = useStatisticsStore()
const data = computed(() => stats.data)
const filters = computed(() => statisticsFilters(route.query))
const periods = computed(() => [
  { value: '7d', label: t('stats.week') },
  { value: '30d', label: t('stats.month') },
  { value: '3m', label: t('stats.quarter') }
])
const query = ref('')
const category = ref('all')
const limit = ref(12)
const number = (n: number) => n.toLocaleString(locale.value)
const sampleCount = (n: number) => t('stats.sample', { n: number(n) }, n)
const amount = (n: number) => formatGoldCompact(n, locale.value) + ' ' + t('item.gold')
const reload = () => stats.load(route.query)

let timer: ReturnType<typeof setInterval>
let missedRefresh = false
function refresh() {
  missedRefresh = document.hidden
  if (!missedRefresh && !stats.loading) void reload()
}
function resume() {
  if (missedRefresh) refresh()
}
onMounted(() => {
  if (stats.key !== JSON.stringify(filters.value)) void reload()
  timer = setInterval(refresh, 15 * 60 * 1000)
  document.addEventListener('visibilitychange', resume)
})
onUnmounted(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', resume)
  // Keep request numbers monotonic across a quick exit and return.
  stats.request++
  stats.key = ''
  stats.data = null
  stats.loading = false
  stats.failed = false
})
watch(() => JSON.stringify(filters.value), () => {
  if (route.name === 'statistics') void reload()
})
watch([query, category], () => { limit.value = 12 })

function destination(changes: Partial<typeof filters.value>) {
  const { period, market, product } = { ...filters.value, ...changes }
  return {
    name: 'statistics', params: { lang: route.params.lang || null },
    query: { period: period === '3m' ? undefined : period, market: market === 'all' ? undefined : market, product: product || undefined }
  }
}
function update(changes: Partial<typeof filters.value>) {
  void router.push(destination(changes))
}

const markets = computed(() => {
  const current = 's' + (data.value?.season ?? 16)
  return [...new Set(['all', current, current + '-hc', 'eternal', 'eternal-hc',
    ...(data.value?.markets ?? []), filters.value.market])].map(value => ({ value, label: marketLabel(value) }))
})
function marketLabel(key: string) {
  if (key === 'all') return t('stats.all')
  const [name, hc] = key.split('-')
  const label = name === 'eternal' ? t('item.eternal') : name === 'unknown'
    ? t('stats.unknown') : t('stats.season', { n: name.slice(1) })
  return label + ' · ' + t(hc ? 'item.hardcore' : 'item.softcore')
}

const sharedNames = computed(() => {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const item of catalog.fixedItems.data) {
    if (seen.has(item.label)) duplicates.add(item.label)
    seen.add(item.label)
  }
  return duplicates
})

function identify(product: string) {
  const [kind, key, slot] = product.split(':')
  let label: string | undefined
  let searchName: string | undefined
  let fullName: string | undefined
  let image = ''
  let quality = 'unique'
  let group = 'gear'
  const supplies = ['elixir', 'summoning', 'runewordset']
  if (kind === 'rune') {
    group = 'rune'
    const rune = catalog.findRune(key)
    if (rune) {
      searchName = rune.label
      label = rune.label + ' ' + t('item.rune')
      image = 'rune/' + rune.type + '/' + key
    }
  } else if (kind === 'gem') {
    group = 'gem'
    const gem = catalog.findGem(key)
    if (gem) {
      label = gem.label
      image = 'inventory/gem/' + key
      // Listing search indexes the base gem name followed by its grade.
      if (gem.qualityName) searchName = label.replace(gem.qualityName, '').trim() + ' ' + gem.qualityName
    }
  } else if (supplies.includes(kind)) {
    group = 'supplies'
    if (kind === 'elixir') {
      const elixir = catalog.elixirs.find(e => e.value === key)
      label = elixir?.label
      if (elixir) image = 'consumables/elixir/' + elixir.elixir
    } else if (kind === 'summoning') {
      label = catalog.findSummoning(key)?.label
      if (label) image = 'consumables/summoning/' + key
    } else {
      label = catalog.findRunewordSet(key)?.label
      const rune = catalog.filterRunewordSetRunes(key)[0]
      if (rune) image = 'rune/' + rune.imageType + '/' + rune.imageKey
    }
  } else if (kind === 'fixed') {
    const item = catalog.fixedItems.data.find(f => f.value === Number(key))
    label = item?.label
    if (label && item?.equipmentClass && sharedNames.value.has(label)) {
      const equipment = catalog.findEquipClass(item.equipmentClass)
      if (equipment) {
        searchName = label
        label += ' (' + equipment.label + ')'
      }
    }
    if (item?.sort != null && item.quality) {
      image = 'fixed/' + item.quality + '-' + item.sort
      quality = item.quality
    }
  } else if (kind === 'aspect') {
    group = 'aspect'
    label = catalog.findAspect(Number(key))?.aspectName
    if (label) image = 'aspect/legendary/' + key
  } else if (kind === 'gear') {
    const equipment = catalog.findEquipClass(slot)
    if (equipment) {
      const grade = catalog.findQuality(key)
      label = [grade?.label, equipment.label].filter(Boolean).join(' ')
      if (grade?.fullName) fullName = grade.fullName + ' ' + equipment.label
      if (itemImgs[equipment.type]?.[slot] > 0) image = equipment.type + '/' + slot + '/0'
      if (grade) quality = key
    }
  } else group = 'other'
  const needle = searchName || label
  return {
    group, quality, label, fullName,
    image: image ? '/images/items/' + image + '.webp' : '/images/unknown.webp',
    search: needle && kind !== 'gear' && checkSearchName(needle) ? needle : ''
  }
}
const records = computed(() => data.value?.items.map(row => {
  const item = identify(row.product)
  return { ...row, ...item, label: item.label || t('stats.other') }
}) ?? [])
const selected = computed(() => records.value.find(r => r.product === filters.value.product))
const totals = computed(() => summarize(selected.value ? [selected.value] : data.value?.items ?? []))
const days = computed(() => data.value ? dailySeries(data.value) : [])
const ticks = computed(() => {
  const last = days.value.length - 1
  const steps = last <= 6 ? last : 4
  return Array.from({ length: steps + 1 }, (_, i) => {
    const index = Math.round(i * last / (steps || 1))
    return { column: index + 1, label: days.value[index].day.slice(5) }
  })
})
const peak = computed(() => days.value.reduce((a, b) => b.completed > a.completed ? b : a, { completed: 0, day: '' }))
const activeDay = ref('')
const highlight = computed(() => days.value.find(d => d.day === activeDay.value) ?? peak.value)
function pointToDay(event: PointerEvent) {
  if (!event.isPrimary) return
  const { left, width } = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const count = days.value.length
  const index = Math.floor((event.clientX - left) * count / width)
  activeDay.value = days.value[Math.max(0, Math.min(index, count - 1))]?.day ?? ''
}
const categories = computed(() => [
  { value: 'all', label: t('stats.categories') },
  ...[...new Set(records.value.map(r => r.group))].map(value => ({ value, label: t('stats.' + value) }))
])
const results = computed(() => records.value.filter(r =>
  (category.value === 'all' || r.group === category.value) &&
  (matchesProduct(r.label, query.value) || (r.fullName && matchesProduct(r.fullName, query.value)))))
const countOnlyNote = computed(() => {
  const group = results.value[0]?.group
  if ((group === 'gear' || group === 'aspect') && results.value.every(r => r.group === group)) {
    return t(group === 'gear' ? 'stats.gearPrice' : 'stats.aspectPrice')
  }
  return ''
})
const showPrice = computed(() => filters.value.market !== 'all' && !filters.value.market.startsWith('unknown'))
const empty = computed(() => filters.value.product ? !selected.value : !data.value?.items.length)
const emptyProduct = computed(() => filters.value.product && gs.catalogReady ? identify(filters.value.product).label : '')
const priceHint = (group: string) => {
  if (group === 'aspect') return t('stats.countOnly')
  return t(['gear', 'other'].includes(group) ? 'stats.varies' : 'stats.few')
}
function resetSearch() {
  category.value = 'all'
  query.value = ''
}
watch([() => filters.value.market, () => filters.value.period], resetSearch)
watch(filters, () => { activeDay.value = '' })
</script>

<template>
  <section class="statistics" :aria-busy="stats.loading">
    <div class="filters q-mb-md">
      <q-select
        :model-value="filters.market" :options="markets" :label="t('stats.market')"
        outlined dense emit-value map-options hide-bottom-space
        dropdown-icon="img:/images/icons/dropdown.svg" popup-content-class="scroll bordered"
        @update:model-value="update({ market: $event })"
      />
      <q-btn-toggle
        :model-value="filters.period" :options="periods" class="periods"
        no-caps no-wrap unelevated spread padding="0 8px" toggle-color="primary" toggle-text-color="dark"
        :aria-label="t('stats.period')" @update:model-value="update({ period: $event })"
      />
    </div>

    <q-btn v-if="filters.product" flat dense no-caps class="q-mb-sm" :to="destination({ product: '' })">
      <img src="/images/icons/chevron_right.svg" class="icon rotate-180 q-mr-xs" alt="" width="16" height="16" />
      {{ t('stats.back') }}
    </q-btn>

    <div v-if="stats.failed" class="state" role="alert">
      <p>{{ t('stats.error') }}</p>
      <D4Btn dialog-action="primary" :label="t('stats.retry')" @click="reload" />
    </div>
    <div v-else-if="!data" role="status" class="state">
      <q-spinner color="primary" size="26px" /> {{ t('stats.loading') }}
    </div>
    <template v-else>
      <p v-if="gs.catalogFailed" role="alert">{{ t('stats.catalogError') }}</p>
      <div v-if="empty" class="state" role="status">
        <img class="icon" src="/images/icons/list.svg" alt="" width="32" height="32" />
        <h2 v-if="emptyProduct" class="text-h6 q-ma-none">{{ emptyProduct }}</h2>
        {{ t(filters.product ? 'stats.emptyProduct' : 'stats.empty') }}
      </div>
      <template v-else>
        <q-card flat class="card-item" :class="selected?.quality || 'unique'">
          <div class="inner">
            <div v-if="selected && gs.catalogReady" class="spread detail q-mb-md">
              <div class="product">
                <img class="thumb" :src="selected.image" width="60" height="64" alt="" />
                <h2 class="text-h6 q-ma-none">{{ selected.label }}</h2>
              </div>
              <D4Btn
                v-if="selected.search" :label="t('stats.listings')" dialog-action="primary"
                @click="$emit('search-listings', selected.search)"
              />
            </div>
            <div class="totals">
              <div v-for="(value, key) in totals" :key="key">
                <span>{{ t('stats.' + key) }}</span>
                <strong>{{ t('stats.n', { n: number(value) }) }}</strong>
              </div>
            </div>
            <p class="caption text-center">{{ t('stats.rule') }}</p>

            <div v-if="selected" class="quote q-mt-md">
              <p v-if="selected.group === 'gear'">{{ t('stats.gearPrice') }}</p>
              <p v-else-if="selected.group === 'aspect'">{{ t('stats.aspectPrice') }}</p>
              <template v-else-if="showPrice">
                <div class="spread">
                  <span>{{ t('stats.offer') }}</span>
                  <b>{{ selected.gold ? amount(selected.gold.median) : priceHint(selected.group) }}</b>
                </div>
                <div v-if="selected.gold" class="spread">
                  <span>{{ t('stats.spread') }}</span>
                  <b>{{ amount(selected.gold.low) }} – {{ amount(selected.gold.high) }}</b>
                </div>
                <p v-if="selected.gold || selected.samples">{{ sampleCount(selected.samples) }}</p>
                <p class="caption">{{ t('stats.note') }}</p>
              </template>
              <p v-else>{{ t(filters.market === 'all' ? 'stats.pick' : 'stats.unclassified') }}</p>
            </div>

            <D4Separator class="q-my-md" />
            <div class="spread chart-heading">
              <h2 class="text-subtitle1 text-weight-bold q-ma-none">{{ t('stats.daily') }}</h2>
              <span v-if="activeDay">{{ highlight.day }} · {{ t('stats.n', { n: number(highlight.completed) }) }}</span>
              <span v-else>{{ t('stats.peak', { date: peak.day, n: number(peak.completed) }) }}</span>
            </div>
            <div class="plot" aria-hidden="true" :style="{ '--days': days.length }">
              <div class="scale"><span>{{ number(peak.completed) }}</span><span>0</span></div>
              <div
                class="bars" @pointerdown="pointToDay" @pointermove="pointToDay"
                @pointerleave="$event.pointerType === 'mouse' && (activeDay = '')"
              >
                <div v-for="d in days" :key="d.day" class="bar" :class="{ 'is-active': activeDay === d.day }">
                  <i class="bg-primary" :style="{ height: 100 * d.completed / (peak.completed || 1) + '%' }"></i>
                </div>
              </div>
              <div class="labels">
                <span v-for="tick in ticks" :key="tick.column" :style="{ gridColumn: tick.column }">{{ tick.label }}</span>
              </div>
            </div>
            <q-expansion-item
              dense expand-icon="img:/images/icons/dropdown.svg" class="by-day"
              :label="t('stats.byDay')"
            >
              <q-markup-table flat dense class="scroll-days scroll">
                <thead>
                  <tr>
                    <th class="text-left">{{ t('stats.date') }}</th>
                    <th class="text-right">{{ t('stats.completed') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="d in days" :key="d.day">
                    <td>{{ d.day }}</td>
                    <td class="text-right">{{ number(d.completed) }}</td>
                  </tr>
                </tbody>
              </q-markup-table>
            </q-expansion-item>
          </div>
        </q-card>

        <q-card v-if="!filters.product && gs.catalogReady" flat bordered class="ranking q-mt-md overflow-hidden">
          <q-card-section>
            <div class="row items-center">
              <h2 class="text-subtitle1 text-weight-bold q-ma-none">{{ t('stats.rank') }}</h2>
              <q-badge class="q-ml-sm result-count" outline :label="number(results.length)" />
            </div>
            <div class="lookup">
              <q-input
                v-model="query" outlined dense hide-bottom-space autocomplete="off"
                :label="t('stats.find')" :aria-label="t('stats.find')" @keydown.esc="query = ''"
              >
                <template #prepend>
                  <img class="icon" src="/images/icons/search.svg" width="18" height="18" alt="" />
                </template>
                <template v-if="query" #append>
                  <q-btn flat dense size="xs" :aria-label="t('btn.delete')" @click="query = ''">
                    <q-icon class="icon" name="img:/images/icons/close.svg" size="xs" />
                  </q-btn>
                </template>
              </q-input>
              <q-select
                v-model="category" :options="categories" :label="t('stats.category')" outlined dense
                hide-bottom-space emit-value map-options dropdown-icon="img:/images/icons/dropdown.svg"
                popup-content-class="scroll bordered"
              />
            </div>
            <p v-if="countOnlyNote" class="caption">{{ countOnlyNote }}</p>
            <p v-else-if="!showPrice" class="caption">{{ t(filters.market === 'all' ? 'stats.pick' : 'stats.unclassified') }}</p>
          </q-card-section>
          <template v-if="results.length">
            <div class="columns text-caption">
              <span class="text-left">{{ t('stats.product') }}</span>
              <span>{{ t('stats.completed') }}</span>
              <span>{{ t(showPrice ? 'stats.offer' : 'stats.direct') }}</span>
            </div>
            <q-list separator>
              <q-item
                v-for="r in results.slice(0, limit)" :key="r.product"
                class="columns listing" :active="false" :to="destination({ product: r.product })"
              >
                <div class="product">
                  <img class="thumb" :src="r.image" alt="" loading="lazy" width="40" height="44" />
                  <span>{{ r.label }}</span>
                </div>
                <b><span class="sr-only">{{ t('stats.completed') }} </span>{{ number(r.completed) }}</b>
                <span v-if="!showPrice"><span class="sr-only">{{ t('stats.direct') }} </span>{{ number(r.direct) }}</span>
                <span v-else-if="r.gold" class="price">
                  <span class="sr-only">{{ t('stats.offer') }} </span>{{ amount(r.gold.median) }}
                  <small>{{ sampleCount(r.samples) }}</small>
                </span>
                <small v-else>{{ priceHint(r.group) }}</small>
                <img class="icon" src="/images/icons/chevron_right.svg" width="16" height="16" alt="" />
              </q-item>
            </q-list>
          </template>
          <div v-else class="state" role="status">
            {{ t('stats.noMatch') }}
            <D4Btn dialog-action="primary" :label="t('stats.reset')" @click="resetSearch" />
          </div>
          <div v-if="results.length > limit" class="text-center q-pa-md">
            <D4Btn dialog-action="primary" :label="t('stats.more') + ' (' + limit + ' / ' + results.length + ')'" @click="limit += 12" />
          </div>
        </q-card>
      </template>
    </template>

    <q-expansion-item
      class="method q-mt-md" :label="t('stats.method')" expand-icon="img:/images/icons/dropdown.svg"
      icon="img:/images/icons/info.svg"
    >
      <div class="q-pa-md">
        <p>{{ t('stats.about') }}</p>
        <p>{{ t('stats.aboutPrice') }} {{ t('stats.note') }}</p>
        <p>{{ t('stats.aboutTime') }} {{ t('stats.unclassified') }}</p>
      </div>
    </q-expansion-item>
  </section>
</template>

<style scoped>
.statistics {
  font-variant-numeric: tabular-nums;
  word-break: keep-all;
  overflow-wrap: anywhere;
}
p { margin: 0; }
.spread, .product { display: flex; align-items: center; gap: 8px; }
.spread { flex-wrap: wrap; justify-content: space-between; }
.caption, small, .totals span, .chart-heading span, .by-day { font-size: 13px; }
.filters, .lookup {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(246px, 40%);
  gap: 12px;
}
.state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 44px 16px;
  text-align: center;
}
.statistics .card-item .inner { padding: 20px 24px 12px; }
.totals { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); text-align: center; }
.totals > div { display: flex; flex-direction: column; justify-content: end; padding: 0 4px; }
strong { font-size: 26px; font-weight: 600; line-height: 1.4; }
.totals + p, .quote p + p, .method p + p { margin-top: 10px; }
.quote .spread { margin-bottom: 6px; }
.plot {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-rows: 116px auto;
  margin: 14px 18px 4px 0;
}
.scale { min-width: 32px; padding-right: 8px; display: flex; flex-direction: column; justify-content: space-between; }
.scale, .labels { font-size: 12px; }
.bars, .labels {
  grid-column: 2;
  display: grid;
  grid-template-columns: repeat(var(--days), minmax(0, 1fr));
}
.labels { margin-top: 5px; justify-items: center; white-space: nowrap; }
.bars { touch-action: pan-y pinch-zoom; }
.bar { display: flex; align-items: end; justify-content: center; }
.bar i { width: 80%; max-width: 36px; }
.bar.is-active { background: var(--q-tiny); }
.by-day :deep(.q-item) { padding: 4px 0; min-height: 36px; }
.scroll-days { max-height: 240px; }
th { position: sticky; top: 0; z-index: 1; background: var(--q-dark); }
.body--light th { background: var(--q-light); }
.result-count { color: var(--q-primary); }
.body--light .result-count { color: var(--dialog-action-primary); }
.lookup { margin-top: 12px; grid-template-columns: minmax(0, 1fr) minmax(222px, 30%); }
.lookup + .caption { margin-top: 8px; }
.columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 17% 30% 16px;
  align-items: center;
  text-align: right;
  gap: 8px;
  padding: 9px 16px;
}
.listing .icon { opacity: .65; }
.product { font-weight: 600; text-align: left; }
.thumb { flex: none; object-fit: contain; }
.price small { display: block; }
.method :deep(.q-item__section--avatar) { min-width: 32px; }
.body--dark .method :deep(.q-item__section--avatar img) { filter: invert(1); }
.statistics :deep(:focus-visible:not(input)) { outline: 2px solid var(--q-primary); outline-offset: -2px; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
@media (max-width: 599px) {
  .filters { grid-template-columns: 1fr; gap: 8px; }
  .periods { min-height: 40px; }
  .statistics .card-item .inner { padding: 17px 12px 9px; }
  .caption, .chart-heading span, .totals span, small { font-size: 12px; }
  .chart-heading { gap: 2px 6px; }
  strong { font-size: 21px; }
  .lookup { grid-template-columns: 1fr; gap: 8px; }
  .ranking .q-card__section { padding: 12px 9px; }
  .columns { padding: 9px 6px; gap: 4px; grid-template-columns: minmax(0, 1fr) minmax(66px, 17%) 28% 14px; }
  .listing { font-size: 13px; }
  .listing .thumb { width: 30px; height: 36px; }
  .listing .product { gap: 5px; }
  .plot { grid-template-rows: 92px auto; margin-right: 15px; }
  .labels, .scale { font-size: 10px; }
  .detail { justify-content: center; }
}
</style>
