<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { debounce, frameDebounce, type QTooltip } from 'quasar'

defineProps<{
  label: string
  message: string
  panel?: boolean
}>()

const trigger = ref<HTMLButtonElement>()
const pointerAnchor = ref<HTMLSpanElement>()
const tooltip = ref<QTooltip>()
const shown = ref(false)
const followsPointer = ref(false)

const showNearPointer = debounce(() => {
  followsPointer.value = true
  shown.value = true
}, 150)

const positionPointerAnchor = (event: PointerEvent) => {
  if (!trigger.value || !pointerAnchor.value) return

  const { left, top } = trigger.value.getBoundingClientRect()
  pointerAnchor.value.style.left = `${event.clientX - left}px`
  pointerAnchor.value.style.top = `${event.clientY - top}px`
  // Recheck the viewport edges as the anchor moves.
  if (shown.value && followsPointer.value) tooltip.value?.updatePosition()
}
const movePointerAnchor = frameDebounce(positionPointerAnchor)

const onPointerEnter = (event: PointerEvent) => {
  if (event.pointerType === 'mouse') {
    positionPointerAnchor(event)
    showNearPointer()
  }
}

const onPointerMove = (event: PointerEvent) => {
  if (
    event.pointerType === 'mouse' &&
    (showNearPointer.isPending || (shown.value && followsPointer.value))
  ) {
    movePointerAnchor(event)
  }
}

const cancelPointerUpdates = () => {
  showNearPointer.cancel()
  movePointerAnchor.cancel()
}

const hide = () => {
  cancelPointerUpdates()
  shown.value = false
}

const onPointerLeave = (event: PointerEvent) => {
  if (event.pointerType === 'mouse') hide()
}

const showAtControl = () => {
  cancelPointerUpdates()
  followsPointer.value = false
  shown.value = true
}

const onClick = (event: MouseEvent) => {
  if (
    'pointerType' in event && event.pointerType === 'mouse' &&
    (showNearPointer.isPending || (shown.value && followsPointer.value))
  ) return
  showAtControl()
}

const onFocus = (event: FocusEvent) => {
  if ((event.currentTarget as HTMLButtonElement).matches(':focus-visible')) showAtControl()
}

onBeforeUnmount(cancelPointerUpdates)

watch(shown, (visible, _previous, onCleanup) => {
  if (!visible) return

  const dismissOutside = (event: PointerEvent) => {
    if (!trigger.value?.contains(event.target as Node)) hide()
  }
  document.addEventListener('pointerdown', dismissOutside, true)
  onCleanup(() => document.removeEventListener('pointerdown', dismissOutside, true))
})
</script>

<template>
  <button
    ref="trigger"
    type="button"
    class="absolute-full fit disabled-control-hint"
    :aria-label="label"
    @pointerenter="onPointerEnter"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
    @focus="onFocus"
    @blur="hide"
    @click="onClick"
  >
    <span ref="pointerAnchor" aria-hidden="true" class="disabled-control-hint-anchor" />
    <q-tooltip
      ref="tooltip"
      :target="followsPointer && pointerAnchor ? pointerAnchor : true"
      v-model="shown"
      no-parent-event
      :anchor="panel && !followsPointer ? 'top middle' : 'bottom middle'"
      self="top middle"
      :offset="[0, 12]"
      transition-show="fade"
      transition-hide="fade"
      :transition-duration="100"
      max-width="240px"
      :class="$q.dark.isActive ? 'bg-grey-4 text-grey-9' : 'bg-grey-9 text-grey-4'"
    >
      {{ message }}
    </q-tooltip>
  </button>
</template>

<style scoped>
.disabled-control-hint {
  z-index: 1;
  border: 0;
  border-radius: 4px;
  padding: 0;
  background: transparent;
  color: inherit;
  cursor: help;
}

.disabled-control-hint:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -2px;
}

.disabled-control-hint-anchor {
  position: absolute;
  inset: 0 auto auto 0;
  width: 1px;
  height: 1px;
  pointer-events: none;
}
</style>
