<script lang="ts">
import { useAccountStore } from 'stores/account-store'
import { useItemStore } from 'stores/item-store'

export default {
  async preFetch({ store, ssrContext, currentRoute, redirect }) {
    if (ssrContext) {
      const { res } = ssrContext
      const source = currentRoute.redirectedFrom
      if (currentRoute.meta.requireAuth || source?.meta.requireAuth) {
        res.setHeader('Cache-Control', 'private, no-store')
      }
      if (currentRoute.name === 'pnf' || currentRoute.name === 'ftc') {
        res.statusCode = currentRoute.name === 'pnf' ? 404 : 503
        return
      }
      if (source) {
        const requiresLogin = source.meta.requireAuth && currentRoute.name === 'tradeList'
        redirect(currentRoute.fullPath, requiresLogin ? 302 : 301)
        return
      }
    }

    const as = useAccountStore(store)
    const is = useItemStore(store)

    const options = import.meta.env.QUASAR_SERVER
      ? {
          headers: {
            Cookie: ssrContext?.req.headers['cookie'],
            'Accept-Language': currentRoute.params.lang || 'ko'
          }
        }
      : undefined

    const promises = [is.getStorage(false, options), as.unreadMessages(options)]

    return Promise.all(promises)
      .then(() => {})
      .catch(() => {})
  }
}
</script>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useQuasar, useMeta } from 'quasar'
import {
  useRoute,
  useRouter,
  RouteRecordName,
  RouteParamsRaw
} from 'vue-router'
import { useI18n } from 'vue-i18n'
import { resolveMessages } from 'src/i18n/resolve-messages'
import { useGlobalStore } from 'stores/global-store'
import {
  knowledgeEntryTitle, pageLocale, publicPageUrls, siteOrigin, supportSection
} from 'src/router/public-pages'
import { useAdBlock } from 'src/composables/adblock'
import BattleTagGuide from 'components/global/BattleTagGuide.vue'
import ConsentBanner from 'components/global/ConsentBanner.vue'

interface IParagraph {
  type: string
  value?: string
  class?: string
  label?: string
  name?: RouteRecordName
  params?: RouteParamsRaw
}

const $q = useQuasar()
const route = useRoute()
const router = useRouter()
const gs = useGlobalStore()
const account = useAccountStore()
const items = useItemStore()
const { t, tm, rt, locale } = useI18n({ useScope: 'global' })
const noticeContents = computed(() => resolveMessages(tm('notice.contents'), rt) as Array<IParagraph>)
const { check } = useAdBlock()

const isDark = ref(
  $q.cookies.has('d4.dark')
    ? $q.cookies.get('d4.dark') === 'true'
    : $q.dark.isActive
)
$q.dark.set(isDark.value)

const reloadAdKey = computed(() => gs.reloadAdKey)

const lang = pageLocale(route.path)
locale.value = lang
$q.lang.set({ ...$q.lang, isoName: lang })

// about Meta
const detail = computed(() => route.name === 'itemInfo'
  ? items.detailItem.find(item => item.itemId === route.params.itemid && !item.loading)
  : undefined)
const pageName = computed(() => {
  const name = items.detailError && route.name === 'itemInfo'
    ? items.detailError === 'missing' ? 'pnf' : 'ftc'
    : route.name
  return name ? `${t(`page.${String(name)}`, 0, { locale: lang })} - ` : ''
})
const itemName = computed(() => {
  const item = detail.value
  const detailName = item && gs.catalogReady ? items.findItemName(item) : item?.name?.trim()
  const name = detailName || knowledgeEntryTitle(route, lang)
  return name ? `${name} - ` : ''
})
const pageUrls = computed(() => route.name === 'itemInfo' && !detail.value
  ? undefined : publicPageUrls(route))
const titleReactive = computed(() =>
  t(
    'seo.title',
    { pageName: pageName.value, itemName: itemName.value },
    { locale: lang }
  )
)
const descReactive = computed(() => {
  if (route.name === 'statistics') return t('stats.description')
  if (route.name === 'knowledgeRuneword') return t('runewordKnowledge.description')
  if (route.name === 'knowledgeRuneRecipe') return t('runeUpgradeKnowledge.description')
  return t('seo.desc', 0, { locale: lang })
})
const keywordsReactive = computed(() => t('seo.keywords', 0, { locale: lang }))

useMeta(() => {
  const urls = pageUrls.value
  const canonical = urls?.[lang]
  return {
    title: titleReactive.value,
    link: urls ? {
      canonical: { rel: 'canonical', href: urls[lang] },
      alternateKo: { rel: 'alternate', hreflang: 'ko', href: urls.ko },
      alternateEn: { rel: 'alternate', hreflang: 'en', href: urls.en }
    } : {},
    meta: {
      ...(!urls && { robots: { name: 'robots', content: 'noindex' } }),
      description: { name: 'description', content: descReactive.value },
      keywords: { name: 'keywords', content: keywordsReactive.value },
      equiv: {
        'http-equiv': 'Content-Type',
        content: 'text/html; charset=UTF-8'
      },
      ogTitle: { property: 'og:title', content: titleReactive.value },
      ogDescription: {
        property: 'og:description',
        content: descReactive.value
      },
      ogUrl: { property: 'og:url', content: canonical ?? siteOrigin },
      ogType: { property: 'og:type', content: 'website' },
      ogImage: {
        property: 'og:image',
        content: 'https://d4.tradurs.com/images/og.png'
      },
      twitterCard: { name: 'twitter:card', content: 'summary' },
      twitterTitle: { name: 'twitter:title', content: titleReactive.value },
      twitterDescription: {
        name: 'twitter:description',
        content: descReactive.value
      },
      twitterUrl: { name: 'twitter:url', content: canonical ?? siteOrigin },
      twitterImage: {
        name: 'twitter:image',
        content: 'https://d4.tradurs.com/images/og.png'
      }
    }
  }
})

const noticeOpen = ref(false)
const initialNoticesDone = ref(false)
const guideVisible = ref(false)
const noticeCookie = 'd4.update.20261211.1'

const afterConsent = () => {
  noticeOpen.value = !$q.cookies.has(noticeCookie)
  initialNoticesDone.value = !noticeOpen.value
}

const close = () => {
  $q.cookies.set(noticeCookie, 'confirm', { expires: 7, path: '/' })
  noticeOpen.value = false
}

const canShowAdNotice = computed(() =>
  initialNoticesDone.value && !account.battleTagGuide && !guideVisible.value &&
  !(route.name === 'support' && supportSection(route) === 'allow')
)
watch([canShowAdNotice, reloadAdKey], ([canShow], _, onCleanup) => {
  if (canShow) {
    const dismiss = check({
      actions: [
        {
          noCaps: true,
          dense: true,
          class: 'no-hover text-underline',
          label: t('btn.allow'),
          color: 'dark',
          handler: () => {
            router.push({
              name: 'support',
              params: { lang: route.params.lang ?? null, section: null },
              hash: '#help-allow'
            })
          }
        }
      ]
    })
    if (dismiss) onCleanup(dismiss)
  }
})

onMounted(() => {
  document.documentElement.setAttribute('lang', locale.value as string)
})
</script>

<template>
  <D4Dialog v-model="noticeOpen" persistent @hide="initialNoticesDone = true">
    <template #top="{ titleId }">
      <q-card-section class="row no-wrap items-center justify-between">
        <div>
          <div
            :id="titleId"
            class="text-weight-bold"
            :class="$q.screen.gt.sm ? 'q-pa-md text-h6' : 'q-pa-sm text-body2'"
          >
            {{ t('notice.title') }}
          </div>
        </div>
        <q-btn
          unelevated
          aria-label="Tradurs Close Button"
          class="no-hover icon"
          :ripple="false"
          @click="noticeOpen = false"
        >
          <img
            src="/images/icons/close.svg"
            width="24"
            height="24"
            alt="Tradurs Close Icon"
          />
        </q-btn>
      </q-card-section>
    </template>
    <template #middle>
      <q-card-section class="scroll notice" style="max-height: 50vh">
        <div
          class="q-pa-md column q-gutter-y-sm"
          :class="$q.screen.gt.sm ? 'text-body2' : 'text-caption'"
        >
          <div class="text-area">{{ t('notice.top') }}</div>
          <div>
            <template
              v-for="(c, i) in noticeContents"
              :key="i"
            >
              <div
                v-if="c.type === 'head'"
                :class="[
                  'q-pt-md q-pb-sm text-subtitle2 text-primary',
                  c.class
                ]"
              >
                {{ c.value }}
              </div>
              <div v-else-if="c.type === 'list'" :class="['list', c.class]">
                {{ c.value }}
              </div>
              <div v-else-if="c.type === 'image'">
                <img
                  :src="c.value"
                  :class="['image', c.class]"
                  alt="Tradurs Notice Image"
                />
              </div>
              <div v-else-if="c.type === 'link'">
                <q-btn
                  :ripple="false"
                  :label="c.label"
                  :aria-label="c.label"
                  class="link text-underline no-hover"
                  :to="{
                    name: c.name,
                    params: { lang: route.params.lang ?? null, ...c.params }
                  }"
                  dense
                  no-caps
                  v-close-popup
                />
              </div>
              <q-space v-else-if="c.type === 'space'" class="space" />
              <q-separator v-else-if="c.type === 'separator'" />
              <div v-else :class="[c.class]">
                {{ c.value }}
              </div>
            </template>
          </div>
          <div class="text-area">{{ t('notice.bottom') }}</div>
        </div>
      </q-card-section>
    </template>
    <template #bottom>
      <q-card-section>
        <div class="q-pa-md text-right">
          <q-btn
            :size="$q.screen.gt.sm ? '' : 'sm'"
            data-cy="notice-dismiss-button"
            outline
            no-caps
            :label="t('notice.close')"
            @click="close"
            :aria-label="t('notice.close')"
          />
        </div>
      </q-card-section>
    </template>
  </D4Dialog>
  <router-view />
  <BattleTagGuide v-if="initialNoticesDone" @showing="guideVisible = true" @hidden="guideVisible = false" />
  <ConsentBanner @resolved="afterConsent" />
</template>

<style scoped>
.notice:deep(.list) {
  margin-left: 40px;
  display: list-item;
  list-style: disc;
  list-style-position: outside;
}

.notice:deep(.image) {
  margin-left: 20px;
  width: auto;
  max-width: 90%;
  max-height: 90%;
  box-shadow: 0 0 1px 0 currentColor;
  border-radius: 4px;
}

.notice:deep(.link) {
  margin-left: 40px;
}

.notice:deep(.space) {
  padding: 16px;
}
</style>
