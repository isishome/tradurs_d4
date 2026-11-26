<script lang="ts">
export default {
  inheritAttrs: false
}
</script>

<script setup lang="ts">
import { computed, useSlots } from 'vue'
import { date } from 'quasar'

import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useAccountStore } from 'src/stores/account-store'
import { useItemStore } from 'src/stores/item-store'

import { Item } from 'src/types/item'
import { clipboard } from 'src/common'

import D4Price from './D4Price.vue'
import D4RunewordSequence from './D4RunewordSequence.vue'
import D4RunewordMaterialStack from './D4RunewordMaterialStack.vue'
import D4Separator from './D4Separator.vue'
import D4User from './D4User.vue'
import D4Material from './D4Material.vue'
import D4ItemCatalogDetails from './item/D4ItemCatalogDetails.vue'
import D4ItemSetDetails from './item/D4ItemSetDetails.vue'
import { findLegacyRuneword } from 'src/data/legacy-runewords'
import { useSharedClock } from 'src/composables/shared-clock'

type Props = {
  data: Item
  loading?: boolean
  disable?: boolean
  history?: boolean
  navigable?: boolean
  showActionsMenu?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  disable: false,
  history: false,
  navigable: false,
  showActionsMenu: true
})
const emit = defineEmits(['copy', 'favorite', 'update-only'])

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const router = useRouter()
const as = useAccountStore()
const itemStore = useItemStore()
const {
  findRuneType,
  findTier,
  findQuality,
  findEquipClass,
  findItemStatus: findStatus,
  findRune,
  findType,
  filterTypes,
  filterMaterials,
  findRunewordSet,
  filterRunewordSetRunes,
  findAspect,
  filterFixedItems,
  findSetGroup,
  filter
} = itemStore

const slots = useSlots()

const hour = 60 * 60
const minute = 60
const now = useSharedClock(() =>
  !props.loading && ['000', '002', '003'].includes(props.data.statusCode)
)
const remainDate = computed(() =>
  date.getDateDiff(
    new Date(['000', '002'].includes(props.data.statusCode)
      ? props.data.endDate : props.data.expDate),
    new Date(now.value),
    'seconds'
  )
)
const remainHours = computed(() =>
  Math.floor(Math.max(remainDate.value / hour, 0))
    .toString()
    .padStart(2, '0')
)
const remainMinutes = computed(() =>
  Math.floor(Math.max((remainDate.value % hour) / minute, 0))
    .toString()
    .padStart(2, '0')
)
const remainSeconds = computed(() =>
  Math.floor(Math.max((remainDate.value % hour) % minute, 0))
    .toString()
    .padStart(2, '0')
)
const remainColor = computed(() =>
  remainDate.value < hour ? `text-red-6` : ''
)
const fixedItem = computed(() =>
  filterFixedItems(props.data.quality, props.data.itemTypeValue1).find(
    (fi) => fi.value === props.data.fixedItemId
  )
)
const runeword = computed(() => findLegacyRuneword(props.data.fixedItemId))
const runewordSet = computed(() =>
  props.data.itemTypeValue1 === 'runewordset'
    ? findRunewordSet(props.data.itemTypeValue2)
    : undefined
)
const runewordSetRunes = computed(() =>
  props.data.itemTypeValue1 === 'runewordset'
    ? filterRunewordSetRunes(props.data.itemTypeValue2)
    : []
)
const setGroup = computed(() => findSetGroup(fixedItem.value?.setGroups?.[0] ?? 0))
const imgSrc = computed(() =>
  props.data.itemTypeValue1 === 'runewordset' && runewordSetRunes.value[0]
    ? `/images/items/rune/${runewordSetRunes.value[0].imageType}/${runewordSetRunes.value[0].imageKey}.webp`
    : props.data.itemType === 'rune'
    ? `/images/items/rune/${props.data.itemTypeValue1}/${props.data.itemTypeValue2}.webp`
    : props.data.itemType === 'aspect'
      ? `/images/items/aspect/legendary/${props.data.itemTypeValue2}.webp`
      : ['gem', 'summoning'].includes(props.data.itemTypeValue1)
        ? `/images/items/${props.data.itemType}/${props.data.itemTypeValue1}/${props.data.itemTypeValue2}.webp`
        : props.data.itemTypeValue1 === 'elixir'
          ? `/images/items/${props.data.itemType}/${props.data.itemTypeValue1}/${
              props.data.itemTypeValue2.split('_')[1]
            }.webp`
          : !!props.data.fixedItemId && fixedItem.value
            ? `/images/items/fixed/${fixedItem.value.quality}-${fixedItem.value.sort}.webp`
            : `/images/items/${props.data.itemType}/${props.data.itemTypeValue1}/${props.data.imageId}.webp`
)
const greaterCount = computed(
  () => props.data.affixes?.filter((a) => a.affixGreater).length
)
const selectable = computed(() => props.data.authorized && filter.mine)
const itemType = computed(
  () => props.data.itemType || (filterTypes()[0].value as string)
)
const qualifiable = computed(
  () =>
    !(
      ['inventory'].includes(itemType.value) &&
      ['gem'].includes(props.data.itemTypeValue1)
    ) && !['rune', 'aspect', 'consumables'].includes(itemType.value)
)
const catalogTooltip = computed(() => {
  const { itemType, itemTypeValue1, itemTypeValue2, ladder } = props.data
  return props.history ? undefined : itemStore.findCatalogTooltip(itemType, itemTypeValue1, itemTypeValue2, ladder)
})
const showCatalogDetails = computed(() => !props.history && (
  !!catalogTooltip.value || itemType.value === 'rune' ||
  (props.data.itemTypeValue1 === 'summoning' && filterMaterials(props.data.itemTypeValue2).length > 0)
))
const descriptable = computed(
  () =>
    showCatalogDetails.value ||
    runewordSetRunes.value.length > 0 ||
    ['rune', 'aspect'].includes(itemType.value)
)
const requiredLevel = computed(() => catalogTooltip.value?.tooltipLevel ?? props.data.level)
const showLevel = computed(() => {
  if (props.data.itemTypeValue1 === 'summoning') {
    return props.history ? props.data.level > 0 : catalogTooltip.value?.tooltipLevel != null
  }
  return props.data.itemTypeValue1 !== 'runewordset'
})
const itemName = computed(
  () =>
    ((props.data.itemType === 'rune'
      ? `${findRune(props.data.itemTypeValue2)?.label} ${
          findType('rune')?.label
        }`
      : props.data.itemType === 'aspect'
        ? findAspect(Number(props.data.itemTypeValue2))?.aspectName
        : !!props.data.fixedItemId && fixedItem.value
          ? fixedItem.value.label
          : qualifiable.value
            ? props.data.name
            : props.data.itemTypeValue1 === 'gem'
              ? itemStore.gems.find((g) => g.value === props.data.itemTypeValue2)?.label
              : props.data.itemTypeValue1 === 'elixir'
                ? itemStore.elixirs.find((e) => e.value === props.data.itemTypeValue2)
                    ?.label
                : props.data.itemTypeValue1 === 'summoning'
                  ? itemStore.summonings.find(
                      (s) => s.value === props.data.itemTypeValue2
                    )?.label
                  : props.data.itemTypeValue1 === 'runewordset'
                    ? runewordSet.value?.label
                  : undefined) ?? t('item.unknown')) as string
)
const isList = computed(() => route.name === 'tradeList')
const canNavigate = computed(() => props.navigable || isList.value)
const goItemDetail = () => {
  if (canNavigate.value)
    router.push({
      name: 'itemInfo',
      params: { itemid: props.data.itemId, lang: route.params.lang ?? 'ko' }
    })
}

const onCopy = () => {
  clipboard(
    `${document.location.origin}/${route.params.lang || 'ko'}/item/${
      props.data.itemId
    }`,
    t('item.url')
  )
}

</script>

<template>
  <div v-show="greaterCount > 0" class="greater-mark">
    <div class="row items-center q-gutter-xs">
      <q-icon
        v-for="(gc, idx) in greaterCount"
        :key="idx"
        class="icon greater active q-ml-xs"
        :name="`img:/images/attribute_types/${
          $q.dark.isActive ? 'greater' : 'greater_invert'
        }.svg`"
      />
    </div>
  </div>
  <q-card
    class="card-item non-selectable no-scroll full-height overflow-hidden"
    :class="[
      data.expanded ? 'expanded' : 'no-expanded',
      data.quality,
      data.itemType,
      `status-${data.statusCode}`
    ]"
    v-bind="$attrs"
  >
    <div class="inner">
      <q-card-section>
        <div class="item-image-wrap">
          <D4RunewordMaterialStack
            v-if="!loading && runewordSetRunes.length > 0"
            :runes="runewordSetRunes"
            fill
            scale-legacy
          />
          <q-img
            v-else-if="!loading"
            class="item-image"
            fit="contain"
            position="center"
            :src="imgSrc"
            alt="Tradurs Item Image"
            no-spinner
            no-transition
          />
        </div>
        <div class="user-area row justify-end">
          <div
            class="column justify-center items-end"
            :class="{ 'q-gutter-xs': !$q.screen.lt.sm || loading }"
          >
            <q-skeleton
              v-if="loading"
              width="40px"
              :height="$q.screen.lt.sm ? '16px' : '18px'"
            />
            <div v-if="!loading" class="row items-center q-gutter-x-sm">
              <template v-if="!data.forDisplay && !history">
                <div
                  v-if="['000', '002', '003'].includes(data.statusCode)"
                  class="date"
                  :class="remainColor"
                >
                  {{ remainHours }}:{{ remainMinutes }}:{{ remainSeconds }}
                </div>
                <div
                  v-else-if="data.statusCode === '001'"
                  class="date complete"
                >
                  {{ date.formatDate(data.updDate, 'YY.MM.DD') }}
                </div>
                <div>
                  {{ findStatus(data.statusCode)?.label }}
                </div>
              </template>
              <div v-else-if="data.forDisplay">
                {{ t('item.forDisplay') }}
              </div>
            </div>
            <div v-if="slots['top-right']">
              <slot name="top-right"></slot>
            </div>
            <D4Price :data="data.price" :progress="loading" />
            <D4User
              v-if="!data.forDisplay && !history"
              :data="data.user"
              :label="t('seller')"
              :disable="disable"
              :progress="loading"
              :authorized="data.authorized"
              @update="() => emit('update-only', data.itemId)"
            />
          </div>
        </div>
        <div
          class="column items-start q-pa-sm relative-position"
          :class="{ 'q-gutter-xs': !$q.screen.lt.sm || loading }"
        >
          <div v-if="loading">
            <q-skeleton
              width="100px"
              :height="$q.screen.lt.sm ? '10px' : '16px'"
            />
          </div>
          <div>
            <div
              v-if="!loading"
              class="row items-center q-gutter-x-xs text-overline no-wrap"
              style="line-height: 1.6"
            >
              <div :class="[data.hardcore ? 'text-red-8' : 'text-blue-6']">
                {{ data.hardcore ? t('item.hardcore') : t('item.softcore') }}
              </div>
              <div>:</div>
              <div class="text-primary">
                {{ data.ladder ? t('item.seasonal') : t('item.eternal') }}
              </div>
            </div>
          </div>
          <div v-if="loading">
            <q-skeleton
              width="150px"
              :height="$q.screen.lt.sm ? '16px' : '24px'"
            />
          </div>
          <div class="name-place">
            <div
              v-if="!loading"
              class="row items-center q-gutter-xs q-mb-xs no-wrap"
            >
              <q-checkbox
                v-if="selectable"
                v-model="data.selected"
                dense
                size="xs"
                class="text-caption"
                :title="itemName"
              >
                <div class="name stress ellipsis-2-lines">
                  {{ itemName }}
                </div>
              </q-checkbox>
              <div
                v-else
                class="name stress"
                :title="itemName"
                :class="[
                  { 'cursor-pointer': canNavigate },
                  { 'ellipsis-2-lines': route.name !== 'itemInfo' }
                ]"
                :tabindex="canNavigate ? 0 : undefined"
                :role="canNavigate ? 'link' : undefined"
                @click="goItemDetail"
                @keydown.enter="goItemDetail"
              >
                {{ itemName }}
              </div>
              <div
                v-if="data.quantity > 1"
                class="row items-center q-gutter-x-xs no-wrap"
              >
                <div class="text-lowercase">x</div>
                <div>{{ data.quantity }}</div>
              </div>
              <div v-if="!history && showActionsMenu" class="more-action">
                <q-btn
                  dense
                  flat
                  aria-label="Tradurs More Button"
                  :ripple="false"
                  class="no-hover"
                  padding="0"
                >
                  <img
                    class="icon"
                    src="/images/icons/morevert.svg"
                    :width="$q.screen.lt.sm ? 16 : 22"
                    :height="$q.screen.lt.sm ? 16 : 22"
                    alt="Tradurs More Icon"
                  />
                  <q-menu
                    auto-close
                    class="no-shadow"
                    anchor="top end"
                    self="bottom start"
                    :class="[$q.dark.isActive ? 'bg-grey-4' : 'bg-grey-9']"
                  >
                    <q-item
                      v-if="as.signed"
                      :class="[
                        $q.dark.isActive ? 'text-grey-9' : 'text-grey-4'
                      ]"
                      :dense="$q.screen.lt.sm"
                      clickable
                      @click="
                        () => emit('favorite', data.itemId, !data.favorite)
                      "
                    >
                      <q-item-section side>
                        <img
                          :class="{ invert: !$q.dark.isActive }"
                          :src="
                            data.favorite
                              ? '/images/icons/unfavorite.svg'
                              : '/images/icons/favorite.svg'
                          "
                          width="24"
                          height="24"
                          alt="Tradurs Favorite Icon"
                        />
                      </q-item-section>
                      <q-item-section>{{
                        data.favorite ? t('btn.unfavorite') : t('btn.favorite')
                      }}</q-item-section>
                    </q-item>
                    <q-item
                      v-if="as.signed"
                      :class="[
                        $q.dark.isActive ? 'text-grey-9' : 'text-grey-4'
                      ]"
                      :dense="$q.screen.lt.sm"
                      clickable
                      @click="() => emit('copy', data.itemId)"
                    >
                      <q-item-section side>
                        <img
                          :class="{ invert: !$q.dark.isActive }"
                          src="/images/icons/copy.svg"
                          width="24"
                          height="24"
                          alt="Tradurs Copy Icon"
                        />
                      </q-item-section>
                      <q-item-section>{{ t('btn.copy') }}</q-item-section>
                    </q-item>
                    <q-item
                      :class="[
                        $q.dark.isActive ? 'text-grey-9' : 'text-grey-4'
                      ]"
                      :dense="$q.screen.lt.sm"
                      clickable
                      @click="onCopy"
                    >
                      <q-item-section side>
                        <img
                          :class="{ invert: !$q.dark.isActive }"
                          src="/images/icons/share.svg"
                          width="24"
                          height="24"
                          alt="Tradurs Share Icon"
                        />
                      </q-item-section>
                      <q-item-section>{{ t('btn.share') }}</q-item-section>
                    </q-item>
                  </q-menu>
                </q-btn>
              </div>
            </div>
          </div>
          <div v-if="loading">
            <q-skeleton
              width="100px"
              :height="$q.screen.lt.sm ? '16px' : '18px'"
            />
          </div>
          <div
            v-show="
              !loading && (qualifiable || ['aspect'].includes(data.itemType))
            "
            class="stress"
            style="opacity: 0.6"
          >
            {{ findTier(data.tier)?.fullName }}
            {{ findQuality(data.quality)?.fullName }}
            {{
              findEquipClass(data.itemTypeValue1)?.label ||
              findType(data.itemType)?.label
            }}
          </div>
          <div
            v-show="!loading && ['rune'].includes(data.itemType)"
            class="stress"
            style="opacity: 0.6"
          >
            {{ findQuality(data.quality)?.fullName }}
            {{ findRuneType(findRune(data.itemTypeValue2)?.type)?.label }}
          </div>
          <div v-show="data.power > 0">
            {{
              t('item.power', {
                p: data.power,
                u: data.upgrade ? ` + ${data.upgrade * 5}` : ''
              })
            }}
          </div>
          <div v-if="loading">
            <q-skeleton
              width="130px"
              :height="$q.screen.lt.sm ? '16px' : '18px'"
            />
          </div>
        </div>
      </q-card-section>
      <D4Separator v-show="qualifiable || descriptable" type="left" />

      <q-card-section v-if="runeword && !loading" class="q-py-sm">
        <D4RunewordSequence :rune-codes="runeword.runeCodes" />
      </q-card-section>

      <q-card-section
        v-show="
          loading ||
          (!loading &&
            (showCatalogDetails || ['rune', 'aspect'].includes(data.itemType) ||
              data.properties?.length > 0 ||
              ['summoning', 'runewordset'].includes(data.itemTypeValue1)))
        "
      >
        <div class="q-px-sm">
          <q-item
            v-if="loading"
            v-for="c in 2"
            :key="c"
            style="min-height: 10px; padding: 3px"
          >
            <q-item-section side class="q-pr-sm">
              <q-skeleton type="circle" width="10px" height="10px" />
            </q-item-section>
            <q-item-section>
              <q-item-label>
                <q-skeleton
                  type="rect"
                  width="65%"
                  :height="$q.screen.lt.sm ? '14px' : '18px'"
                />
              </q-item-label>
            </q-item-section>
          </q-item>
          <div
            v-if="(slots.properties || slots.description || showCatalogDetails) && !loading"
            class="column"
            :class="{ 'q-gutter-y-xs': !$q.screen.lt.sm }"
            style="min-height: 25px"
          >
            <slot name="properties"> </slot>
            <slot name="description">
              <D4ItemCatalogDetails
                v-if="showCatalogDetails"
                :item-type="data.itemType"
                :item-type-value1="data.itemTypeValue1"
                :item-type-value2="data.itemTypeValue2"
                :tooltip="catalogTooltip"
              />
            </slot>
          </div>
          <div
            v-if="runewordSetRunes.length > 0 && !loading"
            class="column q-gutter-y-xs"
          >
            <D4Material
              v-for="rune in runewordSetRunes"
              :key="rune.position"
              :data="rune"
            />
          </div>
        </div>
      </q-card-section>
      <D4Separator
        v-show="
          loading ||
          (!loading &&
            (data.properties?.length > 0 || !!slots.description || showCatalogDetails) &&
            data.affixes?.length > 0)
        "
      />
      <q-card-section
        v-show="loading || (!loading && data.affixes?.length > 0)"
      >
        <div class="q-px-sm">
          <q-item
            v-if="loading"
            v-for="c in 3"
            :key="c"
            style="min-height: 10px; padding: 3px"
          >
            <q-item-section side class="q-pr-sm">
              <q-skeleton type="circle" width="10px" height="10px" />
            </q-item-section>
            <q-item-section>
              <q-item-label>
                <q-skeleton
                  type="rect"
                  width="65%"
                  :height="$q.screen.lt.sm ? '14px' : '18px'"
                />
              </q-item-label>
            </q-item-section>
          </q-item>
          <div
            v-if="slots.affixes && !loading"
            class="column"
            :class="{ 'q-gutter-y-xs': !$q.screen.lt.sm }"
            style="min-height: 25px"
          >
            <slot name="affixes"> </slot>
          </div>
        </div>
      </q-card-section>
      <D4ItemSetDetails
        v-if="!loading && fixedItem && setGroup"
        :fixed-item="fixedItem"
        :set-group="setGroup"
      />
      <q-card-section
        v-show="
          !loading &&
          data.properties?.length === 0 &&
          data.affixes?.length === 0 &&
          !slots.description && !showCatalogDetails &&
          !!!setGroup
        "
        :class="$q.screen.lt.sm ? '' : $q.screen.lt.md ? 'q-my-md' : 'q-my-lg'"
      ></q-card-section>
      <q-card-section class="row justify-end">
        <div class="q-px-sm">
          <q-item
            v-if="loading"
            v-for="c in 2"
            :key="c"
            style="min-height: 10px; padding: 3px"
          >
            <q-item-section>
              <q-item-label class="row justify-end">
                <q-skeleton
                  type="rect"
                  width="85%"
                  :height="$q.screen.lt.sm ? '14px' : '18px'"
                />
              </q-item-label>
            </q-item-section>
          </q-item>
          <div
            v-show="showLevel"
            class="column"
            :class="{ 'q-gutter-y-xs': !$q.screen.lt.sm }"
          >
            <div class="text-right q-pt-sm">
              <template v-if="!loading">
                {{ t('item.level') }}: {{ requiredLevel }}
              </template>
              <q-skeleton
                v-else
                type="rect"
                width="100px"
                :height="$q.screen.lt.sm ? '14px' : '18px'"
              />
            </div>
            <slot
              v-if="
                !runeword &&
                slots.restrictions &&
                !loading &&
                data.restrictions.length > 0
              "
              name="restrictions"
            >
            </slot>
          </div>
        </div>
      </q-card-section>
      <q-card-section
        v-if="history"
        :class="{ 'q-my-md': $q.screen.gt.sm && !showLevel }"
      >
        <div :class="{ 'q-py-md': $q.screen.gt.sm && !showLevel }"></div>
      </q-card-section>
      <D4Separator v-show="slots.actions" />
      <q-card-section v-if="slots.actions">
        <slot name="actions"></slot>
      </q-card-section>
    </div>
    <slot name="more" :loading="loading"></slot>
  </q-card>
</template>

<style lang="scss" scoped>
@use '/src/css/card-item' as *;

.date {
  font-family: monospace;
  font-size: 11px;
  line-height: 12px;
  letter-spacing: 0;
}

.complete {
  color: var(--q-legendary);
}

.name-place {
  width: 60%;
}

.name[role='link']:focus-visible {
  border-radius: 2px;
  outline: 2px solid var(--q-primary);
  outline-offset: 2px;
}

.card-item.set .name-place .stress {
  color: var(--q-light-legendary);
}

.more-action {
  position: relative;
  z-index: 3;
  line-height: 24px;
  padding: 0;
  margin: 0 0 0 4px;
}

@media (min-width: 601px) and (hover: hover) {
  /* Only fade the icon. The button anchors the menu outside the card. */
  .card-item:not(:hover) .more-action button:not(:focus-within):not([aria-expanded='true']) .icon {
    opacity: 0;
  }
}

@media (max-width: 600px) {
  .name-place {
    width: 48%;
  }

  .more-action {
    line-height: 18px;
  }
}

.status-002 {
  filter: grayscale(1) opacity(0.5);
}

.user-area {
  position: relative;
  width: 35%;
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 1;
}

.item-image-wrap {
  position: absolute;
  top: 14px;
  right: clamp(150px, 28%, 220px);
  width: clamp(56px, 12vw, 90px);
  height: clamp(56px, 12vw, 90px);
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.item-image {
  width: 100%;
  height: 100%;
}

.item-image:deep(.q-img__image) {
  object-fit: contain !important;
  object-position: center center !important;
}

@media (max-width: 724px) {
  .user-area {
    width: 50%;
    right: 10px;
  }

  .item-image-wrap {
    top: 12px;
    right: auto;
    left: clamp(52%, 57%, calc(100% - 168px));
    width: clamp(46px, 13vw, 68px);
    height: clamp(46px, 13vw, 68px);
  }
}

@media (max-width: 400px) {
  .item-image-wrap {
    display: none;
  }
}
</style>
