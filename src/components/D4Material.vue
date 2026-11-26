<script setup lang="ts">
import { computed } from 'vue'

const legacyRuneImageKeys = new Set(['jah', 'ohm', 'thul', 'vex'])
const runeImageSize = (imageKey?: string) =>
  imageKey && legacyRuneImageKeys.has(imageKey) ? 28 : 40

const props = defineProps({
  data: {
    type: Object,
    required: true
  }
})
const hasRuneImage = computed(() => !!(props.data.imageType && props.data.imageKey))
</script>

<template>
  <div class="row no-wrap q-gutter-x-xs attr-area" :class="hasRuneImage ? 'items-center' : 'items-baseline'">
    <div class="attribute-icon" :class="{ 'rune-image': hasRuneImage }">
      <img
        v-if="hasRuneImage"
        :src="`/images/items/rune/${data.imageType}/${data.imageKey}.webp`"
        :width="runeImageSize(data.imageKey)"
        :height="runeImageSize(data.imageKey)"
        style="display: block; object-fit: contain; object-position: center"
        :alt="`${data.runeCode || data.label} Rune`"
      />
      <q-icon
        v-else
        class="icon rotate-45"
        size="10px"
        name="img:/images/attribute_types/standard.svg"
      />
    </div>
    <div class="row items-center q-gutter-x-xs q-ml-none col">
      <div>{{ data.label }}</div>
      <div v-if="data.runeCode" class="text-grey-6">({{ data.runeCode }})</div>
      <div>x</div>
      <div>{{ data.quantity }}</div>
    </div>
  </div>
</template>

<style scoped>
.rune-image {
  width: 28px;
  height: 28px;
}
</style>
