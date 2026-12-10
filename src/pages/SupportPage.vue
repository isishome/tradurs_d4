<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { scroll } from 'quasar'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { resolveMessages } from 'src/i18n/resolve-messages'
import { helpImageDimensions } from 'src/data/help-image-dimensions'
import { supportSection } from 'src/router/public-pages'

interface Answer {
  type: string
  contents: string
  classes?: string
  name?: string
}

interface Support {
  id: string
  question: string
  answer: Array<Answer>
}

const { getScrollTarget, setVerticalScrollPosition } = scroll
const route = useRoute()
const router = useRouter()
const { t, tm, rt } = useI18n({ useScope: 'global' })
const support = computed(() =>
  resolveMessages(tm('support'), message => rt(message, { x: '{x}' })) as Support[]
)
const mounted = ref(false)
const section = computed(() => mounted.value ? supportSection(route) : String(route.params.section || 'basic'))
const openSections = reactive(new Set([section.value]))
const visitedSections = reactive(new Set(openSections))
const contactOpen = ref(true)

function scrollToSection(id: string) {
  if (id !== section.value) return
  const el = document.getElementById(`help-${id}`)
  if (el) setVerticalScrollPosition(getScrollTarget(el), id === 'basic' ? 0 : el.offsetTop, 100)
}

function openSection(id: string) {
  visitedSections.add(id)
  openSections.add(id)
}

function selectSection(id: string, open: boolean) {
  if (!open) {
    openSections.delete(id)
    return
  }
  openSection(id)
  if (route.hash !== `#help-${id}`) void router.push({
    name: 'support',
    params: { lang: route.params.lang ?? null, section: null },
    query: route.query,
    hash: `#help-${id}`,
    state: { noScrollTop: true }
  })
}

watch(section, id => {
  if (openSections.has(id)) scrollToSection(id)
  else openSection(id)
}, { flush: 'post' })
onMounted(() => {
  const initialSection = section.value
  mounted.value = true
  if (section.value === initialSection && initialSection !== 'basic') scrollToSection(initialSection)
})
</script>

<template>
  <div>
    <div class="top-space"></div>
    <q-list bordered class="rounded-borders">
      <template v-for="(s, idx) in support" :key="s.id">
        <q-separator v-show="idx !== 0" />
        <q-expansion-item
          :id="`help-${s.id}`"
          :model-value="openSections.has(s.id)"
          :class="{ 'no-hover': openSections.has(s.id) }"
          expand-icon="img:/images/icons/dropdown.svg"
          :label="s.question"
          @update:model-value="selectSection(s.id, $event)"
          @after-show="scrollToSection(s.id)"
        >
          <q-item
            class="help-answer row justify-center items-center"
            style="background-color: var(--q-cloud)"
          >
            <q-item-label>
              <div
                v-for="(a, aIdx) in s.answer"
                :key="aIdx"
                class="answer text-center"
                :class="a.type"
              >
                <template v-if="a.type === 'image'">
                  <img
                    v-if="visitedSections.has(s.id)"
                    :src="`/images/help/${s.id}/${a.contents}.webp`"
                    v-bind="helpImageDimensions[`${s.id}/${a.contents}`]"
                    loading="lazy"
                    alt="Tradurs Notice Image"
                  />
                </template>
                <div
                  v-else-if="a.type === 'text'"
                  class="text-area"
                  :class="a.classes"
                >
                  {{ a.contents }}
                </div>
                <div
                  v-else-if="a.type === 'question'"
                  class="text-area text-subtitle1 q-mt-lg text-left text-primary text-weight-bold"
                >
                  {{ a.contents }}
                </div>
                <div
                  v-else-if="a.type === 'answer'"
                  class="text-area text-body2 q-ma-sm text-left"
                >
                  {{ a.contents }}
                </div>
                <a
                  v-else-if="a.type === 'link'"
                  :href="a.contents"
                  target="_blank"
                  rel="noopener noreferrer"
                  >{{ a.name }}</a
                >
              </div>
              <div class="q-py-lg q-my-lg"></div>
            </q-item-label>
          </q-item>
        </q-expansion-item>
      </template>

      <q-separator />
      <q-expansion-item
        v-model="contactOpen"
        :class="{ 'no-hover': contactOpen }"
        expand-icon="img:/images/icons/dropdown.svg"
        :label="t('contact.question')"
      >
        <q-item
          class="row justify-center items-center q-py-xl"
          style="background-color: var(--q-cloud)"
        >
          <q-btn
            aria-label="Tradurs Discord Button"
            :ripple="!$q.dark.isActive"
            tag="a"
            href="https://discord.gg/dwRuWq4enx"
            target="_blank"
            rel="noopener noreferrer"
            color="indigo-6"
            no-caps
          >
            <div class="row items-center q-gutter-sm">
              <img
                class="icon"
                width="24"
                height="24"
                style="padding: 1px"
                src="/images/icons/discord.svg"
                alt="Discord Icon"
              />
              <div>{{ t('contact.title') }}</div>
            </div>
          </q-btn>
        </q-item>
      </q-expansion-item>
    </q-list>
  </div>
</template>

<style scoped>
.help-answer {
  padding-inline: 48px;
}

@media (max-width: 599px) {
  .help-answer {
    padding-inline: 16px;
  }
}

.answer.text {
  min-height: 22px;
}

.answer.image {
  min-height: 60px;
}

.answer:deep(.text-area) {
  min-height: 14px;
  word-break: normal;
  overflow-wrap: break-word;
}

.answer:deep(img) {
  margin-top: 72px;
  margin-bottom: 10px;
  max-width: 100%;
  height: auto;
  object-fit: cover;
  object-position: 0;
  overflow: hidden;
  border-radius: 4px;
  box-shadow: 0 0 1px 1px currentColor;
}

.answer:deep(a) {
  color: var(--q-secondary);
}
</style>
