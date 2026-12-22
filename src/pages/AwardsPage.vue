<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import {
  type Award,
  type Gem,
  type Elixir,
  useItemStore,
  type Summoning
} from 'src/stores/item-store'

import { categories, useAwardsStore } from 'stores/awards-store'
import D4Award from 'components/D4Award.vue'
import D4Btn from 'components/UI/D4Btn.vue'

const { t, n } = useI18n({ useScope: 'global' })
const route = useRoute()
const is = useItemStore()

const awards = useAwardsStore()
const sections = computed(() => categories.map(key => {
  const rows = awards.data?.[key] ?? []
  return {
    key,
    winner: rows.find(row => row.ranking === 1),
    others: rows.filter(row => row.ranking !== 1)
  }
}).filter(section => section.winner || section.others.length))

const price = (row: Award) => n(Number(row.price), 'decimal', { notation: 'compact' })
const itemName = computed(
  () =>
    (
      itemName?: string,
      itemType?: string,
      typeValue1?: string,
      typeValue2?: string
    ) =>
      (itemType === 'rune'
        ? `${is.findRune(typeValue2 ?? '')?.label} ${
            is.findType('rune')?.label
          }`
        : itemType === 'aspect'
        ? is.findAspect(Number(typeValue2))?.aspectName
        : typeValue1 === 'gem'
        ? is.gems.find((g: Gem) => g.value === typeValue2)?.label || null
        : typeValue1 === 'elixir'
        ? is.elixirs.find((e: Elixir) => e.value === typeValue2)?.label || null
        : typeValue1 === 'summoning'
        ? is.summonings.find((s: Summoning) => s.value === typeValue2)?.label ||
          null
        : typeValue1 === 'runewordset'
        ? is.findRunewordSet(typeValue2 ?? '')?.label || null
        : itemName) ?? t('item.unknown')
)

const itemImage = computed(
  () => (awards: Award) =>
    awards.itemType === 'rune'
      ? `/images/items/rune/${awards.itemTypeValue1}/${awards.itemTypeValue2}.webp`
      : awards.itemTypeValue1 === 'runewordset'
      ? (() => {
          const rune = is.filterRunewordSetRunes(
            awards.itemTypeValue2 ?? ''
          )[0]
          return rune
            ? `/images/items/rune/${rune.imageType}/${rune.imageKey}.webp`
            : ''
        })()
      : awards.itemType === 'aspect'
      ? `/images/items/aspect/legendary/${awards.itemTypeValue2}.webp`
      : ['gem', 'summoning'].includes(awards.itemTypeValue1 ?? '')
      ? `/images/items/${awards.itemType}/${awards.itemTypeValue1}/${awards.itemTypeValue2}.webp`
      : awards.itemTypeValue1 === 'elixir'
      ? `/images/items/${awards.itemType}/${awards.itemTypeValue1}/${
          (awards.itemTypeValue2 ?? '').split('_')[1]
        }.webp`
      : `/images/items/${awards.itemType}/${awards.itemTypeValue1}/${awards.imageId}.webp`
)
</script>

<template>
  <div class="column items-center">
    <div class="top-space full-width"></div>
    <template v-if="awards.status === 'loading'">
      <D4Award v-for="key in categories" :key="key" loading />
    </template>
    <template v-else>
      <div
        v-if="!sections.length"
        class="column justify-center items-center text-center q-px-md"
        style="min-height: 40vh"
        role="status"
      >
        {{ t(awards.status === 'published' ? 'awards.noData' : `awards.${awards.status}`) }}
        <D4Btn
          v-if="awards.status !== 'published'"
          dialog-action="primary"
          class="q-mt-sm"
          :label="t('btn.refresh')"
          @click="awards.load(true)"
        />
      </div>
      <D4Award
        v-for="{ key, winner, others } in sections"
        :key="key"
        :vacant="!winner"
      >
        <template #category>{{ t(`awards.${key}.category`) }}</template>
        <template v-if="key === 'highPriced' && winner" #item-name>
          <div class="row justify-center">
            <q-item
              dense
              class="rounded-borders item-name text-body1 text-weight-bold text-amber-8"
              :to="{
                name: 'itemInfo',
                params: { lang: route.params.lang ?? null, itemid: winner.itemId }
              }"
            >
              <q-item-section avatar>
                <q-img :src="itemImage(winner)" />
              </q-item-section>
              <q-item-section>
                <q-item-label>
                  {{ itemName(winner.itemName, winner.itemType, winner.itemTypeValue1, winner.itemTypeValue2) }}
                </q-item-label>
              </q-item-section>
              <q-item-section side>
                <img src="/images/icons/open.svg" class="icon" width="18" height="18" alt="" />
              </q-item-section>
            </q-item>
          </div>
        </template>
        <template v-if="winner" #detail>
          <div v-if="key === 'highPriced'" class="text-h6 text-center text-weight-bold">
            {{ price(winner) }}
          </div>
          <template v-else-if="key === 'bestManners'">+ {{ winner.good }}℃</template>
          <template v-else>{{ winner.items }}{{ t(`awards.${key}.unit`) }}</template>
        </template>
        <template v-if="winner" #battleTag>{{ winner.ranking }}. {{ winner.battleTag }}</template>
        <template #etc>
          <template v-if="key === 'highPriced'">
            <q-separator v-if="others.length" />
            <q-list separator class="rounded-borders">
              <q-item
                v-for="row in others"
                :key="row.ranking"
                class="etc"
                :to="{
                  name: 'itemInfo',
                  params: { lang: route.params.lang ?? null, itemid: row.itemId }
                }"
              >
                <q-item-section>
                  <q-item-label>
                    {{ row.ranking }}.
                    {{ itemName(row.itemName, row.itemType, row.itemTypeValue1, row.itemTypeValue2) }}
                  </q-item-label>
                  <q-item-label class="text-right">{{ row.battleTag }}</q-item-label>
                  <q-item-label caption class="text-right">{{ price(row) }}</q-item-label>
                </q-item-section>
              </q-item>
            </q-list>
          </template>
          <template v-else>
            <div v-for="row in others" :key="row.ranking" class="text-overline etc">
              {{ row.ranking }}. {{ row.battleTag }}
              <template v-if="key === 'bestManners'">+ {{ row.good }}℃</template>
              <template v-else> - {{ row.items }}{{ t(`awards.${key}.unit`) }}</template>
            </div>
          </template>
        </template>
        <template #desc>{{ t(`awards.${key}.desc`) }}</template>
      </D4Award>
    </template>
  </div>
</template>

<style scoped>
.etc {
  line-height: 1.2;
}

.etc:nth-child(1) {
  font-size: 13px;
  opacity: 0.7;
}

.etc:nth-child(2) {
  font-size: 12px;
  opacity: 0.6;
}

.etc:nth-child(3) {
  font-size: 11px;
  opacity: 0.5;
}

.etc:nth-child(4) {
  font-size: 10px;
  opacity: 0.4;
}

.item-name {
  position: absolute;
  top: -38px;
  z-index: 2;
}
</style>
