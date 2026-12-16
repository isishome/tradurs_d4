<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n({ useScope: 'global' })
</script>

<template>
  <D4Tooltip
    icon="img:/images/icons/help.svg"
    :button-label="t('season15.mythicConversion.title')"
  >
    <div class="text-caption mythic-conversion-tooltip">
      <div class="text-weight-bold">
        {{ t('season15.mythicConversion.title') }}
      </div>
      <div>
        {{ t('season15.mythicConversion.description') }}
      </div>
    </div>
  </D4Tooltip>
</template>

<style scoped>
.mythic-conversion-tooltip {
  max-width: 260px;
  line-height: 1.5;
}
</style>
