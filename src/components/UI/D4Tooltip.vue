<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { QMenu, QPopupProxy, useQuasar, type QTooltip } from 'quasar'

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
  buttonLabel: string,
  icon?: string,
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
  padding: 'md',
  dark: undefined
})

const $q = useQuasar()
const hint = useTemplateRef<QTooltip>('hint')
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

// Leave Tab for navigation. QBtn sends a click for Enter and Space.
function onPointerEnter(event: PointerEvent) {
  if (event.pointerType !== 'touch') hint.value?.show()
}

function onPointerLeave(event: PointerEvent) {
  if (event.pointerType !== 'touch') hint.value?.hide()
}

function onFocusOut({ currentTarget, relatedTarget }: FocusEvent) {
  // QBtn moves focus to an internal helper on pointer activation.
  if (currentTarget instanceof Node && relatedTarget instanceof Node && currentTarget.contains(relatedTarget)) return
  hint.value?.hide()
}
</script>
<template>
  <q-btn
    type="button"
    class="hint-trigger"
    :class="{ 'absolute-full fit': !icon && !$slots.trigger }"
    :aria-label="buttonLabel"
    padding="0"
    flat
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
    @focusout="onFocusOut"
    @click.stop="hint?.show()"
  >
    <slot name="trigger">
      <q-icon v-if="icon" class="icon" :name="icon" size="19px" />
    </slot>
    <q-tooltip
      v-if="desktop && !keep"
      ref="hint"
      no-parent-event
      v-bind="placement"
      class="no-padding bg-transparent"
    >
      <div :class="contentClass">
        <slot />
      </div>
    </q-tooltip>
    <component
      v-else
      :is="desktop ? QMenu : QPopupProxy"
      :aria-label="buttonLabel"
      v-bind="desktop ? { ...placement, hover: true, role: 'dialog', class: 'no-shadow bg-transparent' } : {}"
    >
      <div class="rounded-borders" :class="contentClass">
        <slot />
      </div>
    </component>
  </q-btn>
</template>

<style scoped>
.hint-trigger:focus-visible {
  /* QBtn applies Quasar's .no-outline utility with !important. */
  outline: 2px solid var(--q-primary) !important;
  outline-offset: 2px;
}

.hint-trigger.absolute-full {
  margin: 0;
}
</style>
