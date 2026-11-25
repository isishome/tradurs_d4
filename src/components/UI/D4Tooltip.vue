<script setup lang="ts">
import { computed } from 'vue'
import { QMenu, QPopupProxy, useQuasar } from 'quasar'

interface IProps {
  anchor?: 'top left'
  | 'top middle'
  | 'top right'
  | 'top start'
  | 'top end'
  | 'center left'
  | 'center middle'
  | 'center right'
  | 'center start'
  | 'center end'
  | 'bottom left'
  | 'bottom middle'
  | 'bottom right'
  | 'bottom start'
  | 'bottom end'
  | undefined,
  self?: 'top left'
  | 'top middle'
  | 'top right'
  | 'top start'
  | 'top end'
  | 'center left'
  | 'center middle'
  | 'center right'
  | 'center start'
  | 'center end'
  | 'bottom left'
  | 'bottom middle'
  | 'bottom right'
  | 'bottom start'
  | 'bottom end'
  | undefined,
  transitionHide?: string,
  transitionShow?: string,
  transitionDuration?: string | number,
  offset?: [number, number],
  behavior?: 'desktop' | 'mobile' | 'auto',
  keep?: boolean,
  buttonLabel?: string,
  padding?: string,
  dark?: boolean
}

const props = withDefaults(defineProps<IProps>(), {
  anchor: 'center right',
  self: 'center left',
  transitionHide: 'jump-right',
  transitionShow: 'jump-left',
  transitionDuration: 300,
  offset: () => [10, 10],
  behavior: 'auto',
  keep: false,
  buttonLabel: 'Tradurs Tooltip Button',
  padding: 'md',
  dark: undefined
})

const $q = useQuasar()
const desktop = computed(() => !$q.platform.is.mobile || props.behavior === 'desktop')
const placement = computed(() => ({
  anchor: props.anchor,
  self: props.self,
  offset: props.offset,
  transitionHide: props.transitionHide,
  transitionShow: props.transitionShow,
  transitionDuration: props.transitionDuration
}))
const contentClass = computed(() => [
  `q-pa-${props.padding}`,
  (props.dark ?? $q.dark.isActive) ? 'bg-grey-4 text-grey-9' : 'bg-grey-9 text-grey-4'
])
</script>
<template>
  <q-tooltip v-if="desktop && !keep" v-bind="placement" class="no-padding bg-transparent">
    {{dark}}
    <div :class="contentClass">
      <slot />
    </div>
  </q-tooltip>
  <q-btn v-else :class="{ 'absolute fit': !$slots.trigger }" :aria-label="buttonLabel" padding="0" flat @click.stop>
    <slot name="trigger" />
    <component
      :is="desktop ? QMenu : QPopupProxy"
      v-bind="desktop ? { ...placement, hover: true, class: 'no-shadow bg-transparent' } : {}"
    >
      <div class="rounded-borders" :class="contentClass">
        <slot />
      </div>
    </component>
  </q-btn>
</template>
