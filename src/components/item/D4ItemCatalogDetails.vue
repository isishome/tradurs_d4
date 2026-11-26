<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useItemStore, type CatalogTooltip } from 'stores/item-store'
import D4Description from 'components/D4Description.vue'
import D4Material from 'components/D4Material.vue'

const props = defineProps<{
  itemType: string
  itemTypeValue1: string
  itemTypeValue2: string
  tooltip?: CatalogTooltip
}>()

const store = useItemStore()
const { t } = useI18n({ useScope: 'global' })

const descriptions = computed(() => {
  const { itemType, itemTypeValue1: subtype, itemTypeValue2: id } = props
  const rows: { label?: string; text: string; color?: string }[] = []
  const add = (text?: string | null, label?: string, color?: string) => {
    if (text?.trim()) rows.push({ text: text.trim(), label, color })
  }

  if (itemType === 'rune') {
    const rune = store.findRune(id)
    if (rune && rune.type === subtype) {
      if (subtype === 'ritual') {
        add(rune.gain, t('rune.gain'))
      } else {
        add(rune.requires, t('rune.requires'))
        if (rune.cooldown != null) {
          add(`${rune.cooldown}${t('rune.second')}`, t('rune.cooldown'))
        }
      }
      const color = store.findRuneType(subtype)?.color
      for (const effect of rune.effect?.split('|') ?? []) add(effect, undefined, color)
    }
  } else if (itemType === 'aspect') {
    const aspect = store.findAspect(Number(id))
    if (aspect?.aspectCategory === subtype) {
      add(store.findClass(aspect.cls)?.label, t('item.characterClass'))
      const equipment = aspect.equipmentClasses?.split('|')
        .map(code => store.findEquipClass(code)?.label)
        .filter(Boolean)
      add(equipment?.join(', '), t('item.eligibleEquipment'))
    }
  } else if (props.tooltip) {
    for (const line of props.tooltip.tooltip?.split('\n') ?? []) add(line)
  }
  return rows
})

const materials = computed(() => {
  if (props.itemType !== 'consumables' || !props.itemTypeValue2) return []
  if (props.itemTypeValue1 === 'summoning') return store.filterMaterials(props.itemTypeValue2)
  if (props.itemTypeValue1 === 'runewordset') return store.filterRunewordSetRunes(props.itemTypeValue2)
  return []
})
</script>

<template>
  <div v-if="descriptions.length || materials.length" class="catalog-details">
    <D4Description
      v-for="(row, index) in descriptions"
      :key="index"
      :item="row.label"
      :desc="row.text"
      :class="row.color"
    />
    <D4Material
      v-for="material in materials"
      :key="'position' in material ? material.position : material.value"
      :data="material"
    />
  </div>
</template>

<style scoped>
.catalog-details {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;
  overflow-wrap: anywhere;
}
</style>
