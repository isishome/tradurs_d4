<script setup lang="ts">
import type { Item } from 'src/types/item'

import D4Affix from 'components/D4Affix.vue'
import D4Item from 'components/D4Item.vue'
import D4Property from 'components/D4Property.vue'
import D4Restriction from 'components/D4Restriction.vue'

defineProps<{ item: Item }>()
</script>

<template>
  <D4Item
    :data="{ ...item, expanded: true }"
    :loading="item.loading"
    navigable
    :show-actions-menu="false"
  >
    <template #top-right></template>
    <template v-if="item.itemType !== 'aspect'" #properties>
      <D4Property
        v-for="property in item.properties"
        :key="property.valueId"
        :data="property"
      />
    </template>
    <template #affixes>
      <D4Affix
        v-for="affix in item.affixes"
        :key="affix.valueId"
        :data="affix"
      />
    </template>
    <template #restrictions>
      <D4Restriction
        v-for="restriction in item.restrictions"
        :key="restriction.valueId"
        :data="restriction"
      />
    </template>
  </D4Item>
</template>
