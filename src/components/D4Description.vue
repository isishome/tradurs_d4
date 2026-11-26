<script setup lang="ts">
defineProps({
  item: {
    type: String,
    default: undefined
  },
  desc: {
    type: String,
    default: ''
  }
})
</script>

<template>
  <div class="row no-wrap items-baseline q-gutter-x-xs attr-area">
    <div class="attribute-icon">
      <q-icon
        class="icon rotate-45"
        size="10px"
        name="img:/images/attribute_types/standard.svg"
      />
    </div>
    <div class="col"><template v-if="item">{{ item }}: </template>{{ desc }}</div>
  </div>
</template>
