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
import { checkName } from 'src/common'
import { formatGoldCompact } from 'src/utils/price'
import { localDateTime } from 'src/utils/date-time'
import { dailySeries, matchesProduct, statisticsFilters, summarize, type TradeSummary } from 'src/common/trade-statistics'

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
const amount = (n: number) => formatGoldCompact(n, locale.value) + ' ' + t('item.gold')
const reload = () => stats.load(route.query)
const mounted = ref(false)
const refreshTime = computed(() => {
  const instant = data.value?.updatedAt
  if (!instant) return ''
  // SSR and the first client render must agree before the browser applies its time zone.
  return mounted.value ? localDateTime(instant, locale.value) : instant.slice(0, 16).replace('T', ' ') + ' UTC'
})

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
  mounted.value = true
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

function identify(row: TradeSummary) {
  const [kind, key, slot] = row.product.split(':')
  let label: string | undefined
  let searchName: string | undefined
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
    label = catalog.findGem(key)?.label
    if (label) {
      image = 'inventory/gem/' + key
      const qualityName = catalog.findGem(key)?.qualityName
      if (qualityName) searchName = label.replace(qualityName, '').trim()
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
    if (item?.sort != null && item.quality) {
      image = 'fixed/' + item.quality + '-' + item.sort
      quality = item.quality
    }
  } else if (kind === 'aspect') {
    label = catalog.findAspect(Number(key))?.aspectName
    if (label) image = 'aspect/legendary/' + key
  } else if (kind === 'gear') {
    const equipment = catalog.findEquipClass(slot)
    if (equipment) {
      const grade = catalog.findQuality(key)
      label = [grade?.label, equipment.label].filter(Boolean).join(' ')
      if (['weapon', 'armor', 'accessory'].includes(equipment.type)) image = equipment.type + '/' + slot + '/0'
      if (grade) quality = key
    }
  } else group = 'other'
  const needle = searchName || label
  return {
    ...row, group, quality, label: label || t('stats.other'),
    image: image ? '/images/items/' + image + '.webp' : '/images/unknown.webp',
    search: needle && kind !== 'gear' && checkName(needle) ? needle : ''
  }
}
const records = computed(() => data.value?.items.map(identify) ?? [])
const selected = computed(() => records.value.find(r => r.product === filters.value.product))
const totals = computed(() => summarize(selected.value ? [selected.value] : data.value?.items ?? []))
const days = computed(() => data.value ? dailySeries(data.value) : [])
const peak = computed(() => days.value.reduce((a, b) => b.completed > a.completed ? b : a, { completed: 0, day: '' }))
const activeDay = ref('')
const highlight = computed(() => days.value.find(d => d.day === activeDay.value) ?? peak.value)
const categories = computed(() => [
  { value: 'all', label: t('stats.categories') },
  ...[...new Set(records.value.map(r => r.group))].map(value => ({ value, label: t('stats.' + value) }))
])
const results = computed(() => records.value.filter(r =>
  (category.value === 'all' || r.group === category.value) && matchesProduct(r.label, query.value)))
const onlyGear = computed(() => results.value.length > 0 && results.value.every(r => r.group === 'gear'))
const showPrice = computed(() => filters.value.market !== 'all' && !filters.value.market.startsWith('unknown'))
const empty = computed(() => filters.value.product ? !selected.value : !data.value?.items.length)
const priceHint = (group: string) => t(['gear', 'other'].includes(group) ? 'stats.varies' : 'stats.few')
function resetSearch() {
  category.value = 'all'
  query.value = ''
}
watch([() => filters.value.market, () => filters.value.period], resetSearch)
watch(filters, () => { activeDay.value = '' })
</script>

<template>
  <section class="statistics" :aria-busy="stats.loading">
    <header class="spread heading">
      <h1>{{ t('page.statistics') }}</h1>
      <time v-if="data && refreshTime" :datetime="data.updatedAt">{{ t('stats.updated', { time: refreshTime }) }}</time>
    </header>

    <div class="filters">
      <q-select
        :model-value="filters.market" :options="markets" :label="t('stats.market')"
        outlined dense emit-value map-options hide-bottom-space
        dropdown-icon="img:/images/icons/dropdown.svg" popup-content-class="scroll bordered"
        class="market" @update:model-value="update({ market: $event })"
      />
      <q-btn-toggle
        :model-value="filters.period" :options="periods" class="periods"
        no-caps no-wrap unelevated spread padding="0 8px" toggle-color="active"
        :aria-label="t('stats.period')" @update:model-value="update({ period: $event })"
      />
    </div>

    <q-btn v-if="filters.product" flat dense no-caps class="back" :to="destination({ product: '' })">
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
      <div class="spread snapshot">
        <span>{{ data.since }} – {{ data.through }} (UTC+9)</span>
        <span v-if="data.stale" class="delay" role="status">{{ t('stats.stale') }}</span>
        <span v-else>{{ t('stats.today') }}</span>
      </div>
      <div v-if="empty" class="state" role="status">
        <img class="icon" src="/images/icons/list.svg" alt="" width="32" height="32" />
        {{ t('stats.empty') }}
      </div>
      <template v-else>
        <p v-if="gs.catalogFailed" role="alert">{{ t('stats.catalogError') }}</p>
        <q-card flat class="card-item" :class="selected?.quality || 'unique'">
          <div class="inner">
            <div v-if="selected && gs.catalogReady" class="spread detail">
              <div class="product">
                <img class="thumb" :src="selected.image" width="60" height="64" alt="" />
                <h2>{{ selected.label }}</h2>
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

            <div v-if="selected" class="quote">
              <p v-if="selected.group === 'gear'">{{ t('stats.gearPrice') }}</p>
              <template v-else-if="showPrice">
                <div class="spread">
                  <span>{{ t('stats.offer') }}</span>
                  <b>{{ selected.gold ? amount(selected.gold.median) : priceHint(selected.group) }}</b>
                </div>
                <div v-if="selected.gold" class="spread">
                  <span>{{ t('stats.spread') }}</span>
                  <b>{{ amount(selected.gold.low) }} – {{ amount(selected.gold.high) }}</b>
                </div>
                <p v-if="selected.gold || selected.samples">{{ t('stats.sample', { n: number(selected.samples) }) }}</p>
                <p class="caption">{{ t('stats.note') }}</p>
              </template>
              <p v-else>{{ t(filters.market === 'all' ? 'stats.pick' : 'stats.unclassified') }}</p>
            </div>

            <D4Separator class="divider" />
            <div class="spread chart-heading">
              <h2>{{ t('stats.daily') }}</h2>
              <span v-if="activeDay">{{ highlight.day }} · {{ t('stats.n', { n: number(highlight.completed) }) }}</span>
              <span v-else>{{ t('stats.peak', { date: peak.day, n: number(peak.completed) }) }}</span>
            </div>
            <div class="plot" aria-hidden="true">
              <div class="scale"><span>{{ number(peak.completed) }}</span><span>0</span></div>
              <div class="bars" @pointerleave="activeDay = ''">
                <div v-for="d in days" :key="d.day" class="bar" @pointerenter="activeDay = d.day">
                  <i :style="{ height: 100 * d.completed / (peak.completed || 1) + '%' }"></i>
                </div>
              </div>
            </div>
            <div class="labels">
              <span v-for="p in [0, .25, .5, .75, 1]" :key="p">{{ days[Math.round(p * (days.length - 1))]?.day.slice(5) }}</span>
            </div>
            <q-expansion-item
              dense expand-icon="img:/images/icons/dropdown.svg" class="by-day"
              :label="t('stats.byDay')"
            >
              <div class="scroll-days scroll" tabindex="0">
                <table>
                  <thead><tr><th>{{ t('stats.date') }}</th><th>{{ t('stats.completed') }}</th></tr></thead>
                  <tbody><tr v-for="d in days" :key="d.day"><td>{{ d.day }}</td><td>{{ number(d.completed) }}</td></tr></tbody>
                </table>
              </div>
            </q-expansion-item>
          </div>
        </q-card>

        <q-card v-if="!filters.product && gs.catalogReady" flat bordered class="ranking">
          <q-card-section>
            <div class="row items-center">
              <h2>{{ t('stats.rank') }}</h2>
              <q-badge class="q-ml-sm" outline :label="number(results.length)" />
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
            <p v-if="onlyGear" class="caption">{{ t('stats.gearPrice') }}</p>
            <p v-else-if="!showPrice" class="caption">{{ t(filters.market === 'all' ? 'stats.pick' : 'stats.unclassified') }}</p>
          </q-card-section>
          <template v-if="results.length">
            <div class="columns legend">
              <span>{{ t('stats.product') }}</span>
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
                  <small>{{ t('stats.sample', { n: number(r.samples) }) }}</small>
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
      class="method" :label="t('stats.method')" expand-icon="img:/images/icons/dropdown.svg"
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
  --edge: var(--q-dark-border);
  --muted: #bbb9b4;
  --accent: #dfc58d;
  --bar: var(--q-primary);
  --line: rgba(200, 200, 200, .18);
  font-variant-numeric: tabular-nums;
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.body--light .statistics {
  --edge: var(--q-light-border);
  --muted: #605e59;
  --accent: var(--q-light-unique);
  --bar: #896929;
  --line: rgba(30, 30, 30, .16);
}
h1, h2, p { margin: 0; line-height: 1.5; }
h1 { font-size: 22px; font-weight: 650; letter-spacing: -.5px; }
h2 { font-size: 16px; font-weight: 600; }
.spread, .product, .labels { display: flex; align-items: center; gap: 8px; }
.spread, .labels { flex-wrap: wrap; justify-content: space-between; }
.heading {
  padding: 9px 12px 9px 16px;
  border-left: 3px solid var(--q-primary);
  background: linear-gradient(90deg, var(--q-cloud), transparent 78%);
  margin-block: 18px 14px;
}
time, .caption, .snapshot, .labels, .scale, small, .legend {
  color: var(--muted);
  font-size: 13px;
}
.filters, .lookup {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(246px, 40%);
  gap: 12px;
}
.periods { border: 1px solid var(--line); background: var(--q-cloud); }
.periods :deep(.bg-active) {
  color: var(--accent) !important;
  background: color-mix(in srgb, var(--bar) 19%, transparent);
  box-shadow: inset 0 -2px var(--bar);
  font-weight: 700;
}
.back { margin-top: 10px; color: var(--accent); }
.snapshot { margin: 10px 0; gap: 4px 12px; font-size: 12px; }
.delay, .price, .quote b, .chart-heading span, .q-badge { color: var(--accent); }
.state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 44px 16px;
  text-align: center;
  background: var(--q-cloud);
}
.statistics .card-item .inner { padding: 20px 24px 12px; }
.detail { border-bottom: 1px solid var(--line); padding-bottom: 14px; margin-bottom: 16px; }
.detail h2 { font-size: 19px; }
.totals { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); text-align: center; }
.totals > div { display: flex; flex-direction: column; justify-content: end; padding: 0 4px; }
.totals > div + div { border-left: 1px solid var(--line); }
.totals span { color: var(--muted); font-size: 13px; }
strong { font-size: 26px; font-weight: 600; line-height: 1.4; }
.totals > div:first-child strong { color: var(--accent); }
.totals + p, .quote p + p, .method p + p { margin-top: 10px; }
.quote { background: var(--q-cloud); margin-top: 12px; padding: 12px; }
.quote .spread { margin-bottom: 6px; }
.divider { margin: 14px 0; }
.chart-heading span, .by-day { font-size: 13px; }
.plot { display: flex; height: 116px; margin-top: 14px; }
.scale { min-width: 32px; padding-right: 8px; display: flex; flex-direction: column; justify-content: space-between; }
.scale, .labels { font-size: 12px; }
.labels { margin: 5px 0 4px 32px; }
.bars {
  flex: 1;
  display: flex;
  border-block: 1px solid var(--line);
  background: linear-gradient(var(--line), var(--line)) center/100% 1px no-repeat;
}
.bar { flex: 1; display: flex; align-items: end; justify-content: center; }
.bar i { width: 80%; max-width: 36px; background: linear-gradient(var(--accent), var(--bar)); }
.bar:hover { background: var(--q-tiny); }
.by-day :deep(.q-item) { padding: 4px 0; min-height: 36px; }
.scroll-days { max-height: 240px; }
table { width: 100%; border-collapse: collapse; text-align: right; }
th, td { border-bottom: 1px solid var(--line); padding: 7px 12px; }
th { position: sticky; top: 0; background: var(--q-dark); }
.body--light th { background: var(--q-light); }
th:first-child, td:first-child { text-align: left; }
.ranking { margin-top: 16px; border-color: var(--edge); overflow: hidden; }
.body--dark .ranking { background: linear-gradient(180deg, var(--q-dark-unique), var(--q-dark-page)); }
.lookup { margin-top: 12px; grid-template-columns: minmax(0, 1fr) minmax(150px, 30%); }
.lookup + .caption { margin-top: 8px; }
.columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 17% 30% 16px;
  align-items: center;
  text-align: right;
  gap: 8px;
  padding: 9px 16px;
}
.legend { background: var(--q-cloud); font-size: 12px; }
.legend span:first-child { text-align: left; }
.listing { border-left: 3px solid transparent; padding-left: 13px; color: inherit; }
.listing:hover, .listing:focus-visible { border-left-color: var(--q-primary); background: var(--q-cloud); }
.listing .icon { opacity: .65; }
.product { font-weight: 600; text-align: left; }
.thumb { flex: none; object-fit: contain; border: 1px solid var(--line); border-radius: 4px; background: #161511; }
.price small { display: block; }
.method { margin-top: 16px; border-block: 1px solid var(--edge); }
.method :deep(.q-item__section--avatar) { min-width: 32px; }
.body--dark .method :deep(.q-item__section--avatar img) { filter: invert(1); }
.method p { color: var(--muted); }
.statistics :deep(:focus-visible:not(input)) { outline: 2px solid var(--bar); outline-offset: -2px; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
@media (max-width: 599px) {
  .heading { margin-block: 8px 12px; padding: 6px 10px; gap: 2px 8px; }
  h1 { font-size: 19px; }
  h2 { font-size: 15px; }
  .filters { grid-template-columns: 1fr; gap: 8px; }
  .periods { min-height: 40px; }
  .statistics .card-item .inner { padding: 17px 12px 9px; }
  .caption, .chart-heading span, time, .totals span, small { font-size: 12px; }
  .chart-heading { gap: 2px 6px; }
  strong { font-size: 21px; }
  .lookup { grid-template-columns: minmax(0, 1fr) 37%; gap: 6px; }
  .ranking .q-card__section { padding: 12px 9px; }
  .columns { padding: 9px 6px; gap: 4px; grid-template-columns: minmax(0, 1fr) 17% 28% 14px; }
  .listing { padding-left: 3px; font-size: 13px; }
  .listing .thumb { width: 30px; height: 36px; }
  .listing .product { gap: 5px; }
  .plot { height: 92px; }
  .labels, .scale { font-size: 10px; }
  .detail { justify-content: center; }
}
</style>
