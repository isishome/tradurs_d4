<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useItemStore, type FixedItem, type SetGroup } from 'stores/item-store'

const props = defineProps<{ fixedItem: FixedItem; setGroup: SetGroup }>()
const store = useItemStore()
const { t } = useI18n({ useScope: 'global' })
const showSetDetails = ref(false)
const members = computed(() =>
  store.fixedItems.data.filter(item => props.setGroup.fixedItemIds?.includes(item.value as number))
)
const bonuses = computed(() =>
  (props.setGroup.bonusAffixes ?? []).map(bonus => ({
    ...bonus,
    lines: store.findAffix(bonus.affix)?.label.split(/\n/).filter(Boolean) ?? []
  })).filter(bonus => bonus.lines.length)
)
const bonusParts = (line: string) => line.split(/(\{x\}%?|\d+%?|\[[x+]\])/g)
</script>

<template>
  <q-card-section class="set-details-toggle">
    <q-btn
      flat
      dense
      no-caps
      class="full-width no-hover set-details-toggle__button"
      :label="
        showSetDetails ? t('btn.hideItemInfo') : t('btn.showItemInfo')
      "
      :aria-expanded="showSetDetails"
      @click="showSetDetails = !showSetDetails"
    >
      <img
        src="/images/icons/dropdown.svg"
        width="14"
        height="14"
        class="icon q-ml-xs set-details-toggle__icon"
        :class="{ 'set-details-toggle__icon--open': showSetDetails }"
        alt=""
      />
    </q-btn>
  </q-card-section>
  <q-slide-transition>
    <q-card-section v-show="showSetDetails" class="set-description">
      <div>{{ setGroup.label }}</div>
      <ul v-if="members.length" class="group-list">
        <li
          v-for="fi in members"
          :key="fi.value"
          :class="[fixedItem.value === fi.value ? 'stress' : 'text-grey']"
        >
          {{ fi.label }}
        </li>
      </ul>
      <div v-if="setGroup.fixedItemIds?.length" class="stress">
        {{ setGroup.label }} {{ `(1/${setGroup.fixedItemIds?.length})` }}
      </div>
      <div
        v-if="bonuses.length"
        class="stress q-mt-xs q-px-sm"
      >
        <div class="column no-wrap q-gutter-sm">
          <div v-for="bonus in bonuses" :key="bonus.affix">
            <div>
              ({{ bonus.setCount }}) {{ store.findQuality(fixedItem.quality)?.label }}
            </div>
            <ul class="bonus-list">
              <li
                v-for="(line, idx) in bonus.lines"
                :key="idx"
                class="q-px-sm"
              >
                <template v-for="(part, i) in bonusParts(line)" :key="i">
                  <strong v-if="i % 2" :class="part.startsWith('[') ? 'text-grey-6' : 'bonus-number'">{{ part }}</strong>
                  <template v-else>{{ part }}</template>
                </template>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </q-card-section>
  </q-slide-transition>
</template>

<style lang="scss" scoped>
.set-description {
  overflow-wrap: anywhere;

  .bonus-number {
    color: var(--q-unique);
  }
  & .group-list {
    margin-top: 0.5em;
    padding-left: 20px;

    & li {
      position: relative;
      list-style: none;
      padding-left: 20px;

      &::before {
        content: '→';
        position: absolute;
        left: 0;
      }
    }
  }

  & .bonus-list {
    margin-top: 0.5em;
    padding-left: 10px;

    & li {
      padding-left: 0;
    }
  }
}

.set-details-toggle {
  padding: 6px 16px;
}

.set-details-toggle__button {
  min-height: 28px;
  border: 1px solid rgba(128, 128, 128, 0.3);
  border-radius: 4px;
  background-color: rgba(128, 128, 128, 0.1);
  font-size: 11px;
  line-height: 1.2;
}

.set-details-toggle__icon {
  transition: transform 0.2s ease;
}

.set-details-toggle__icon--open {
  transform: rotate(180deg);
}
</style>
