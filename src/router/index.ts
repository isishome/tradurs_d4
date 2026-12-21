import { defineRouter as route } from '#q-app'
import { watch } from 'vue'
import {
  createMemoryHistory,
  createRouter,
  createWebHashHistory,
  createWebHistory
} from 'vue-router'
import routes from './routes'
import { useGlobalStore } from 'src/stores/global-store'
import { useAccountStore } from 'src/stores/account-store'
import { useItemStore } from 'stores/item-store'
import { useStatisticsStore } from 'stores/statistics-store'
import { initMessenger } from 'src/sockets/messenger'
import { hasKnownPageParams, tradePage } from './public-pages'

const prod = import.meta.env.PROD

/*
 * If not building with SSR mode, you can
 * directly export the Router instantiation;
 *
 * The function below can be async too; either use
 * async/await or return a Promise which resolves
 * with the Router instance.
 */

export default route(function (
  { store, ssrContext } /* { store, ssrContext } */
) {
  const createHistory = import.meta.env.QUASAR_SERVER
    ? createMemoryHistory
    : import.meta.env.QUASAR_VUE_ROUTER_MODE === 'history'
      ? createWebHistory
      : createWebHashHistory

  const Router = createRouter({
    scrollBehavior(to, from, savedPosition) {
      if (import.meta.env.QUASAR_SERVER) return
      if (!!history.state.noScrollTop) return
      else if (!!history.state.scrollTop) return { left: 0, top: 0 }

      // The ranking has no height until the overview request finishes.
      if (savedPosition && to.name === 'statistics' && !to.query.product && from.name === 'statistics' && from.query.product) {
        const stats = useStatisticsStore(store)
        if (stats.loading) {
          return new Promise<typeof savedPosition | false>(resolve => {
            const stop = watch(() => stats.loading, loading => {
              if (loading) return
              stop()
              resolve(Router.currentRoute.value === to ? savedPosition : false)
            }, { flush: 'post' })
          })
        }
      }

      return savedPosition || { left: 0, top: 0 }
    },
    routes,

    // Leave this as is and make changes in quasar.conf.js instead!
    // quasar.conf.js -> build -> vueRouterMode
    // quasar.conf.js -> build -> publicPath
    history: createHistory(import.meta.env.QUASAR_VUE_ROUTER_BASE)
  })

  Router.beforeEach(async (to) => {
    if (to.name === 'pnf' || to.name === 'ftc') return

    const lang = to.params.lang || 'ko'
    const gs = useGlobalStore(store)
    const onlyDev = to.matched.some((m) => m.meta.onlyDev)
    if (
      !gs.localeOptions.some(option => option.value === lang) ||
      (onlyDev && prod) || !hasKnownPageParams(to)
    ) {
      return {
        name: 'pnf',
        params: { catchAll: to.path.slice(1).split('/') },
        query: to.query,
        hash: to.hash
      }
    }

    const params = { ...to.params, lang: lang === 'en' ? 'en' : null }
    const query = { ...to.query }
    if (to.name === 'tradeList' && query.page !== undefined) {
      const page = tradePage(query)
      if (page === 1) delete query.page
      else query.page = String(page)
    }
    const normalized = { name: to.name, params, query, hash: to.hash }
    if (Router.resolve(normalized).fullPath !== to.fullPath) return normalized

    const as = useAccountStore(store)
    const is = useItemStore(store)
    as.$api.defaults.headers.common['Accept-Language'] = lang

    if (as.signed === null) {
      const options = import.meta.env.QUASAR_SERVER
        ? {
            headers: {
              Cookie: ssrContext?.req.headers['cookie'],
              'Accept-Language': to.params.lang || 'ko'
            }
          }
        : undefined

      await as
        .checkSign(options)
        .then(() => {})
        .catch(() => {
          as.sign(options)
        })
    }

    if (to.meta.requireAuth && !as.info.id)
      return { name: 'tradeList', params: { lang: params.lang } }

    if (as.info.id && as.messenger === null) {
      try {
        await initMessenger(as, is)
      } catch {
        return { name: 'ftc' }
      }
    }

    return
  })

  Router.afterEach((to, from) => {
    // Keep the trade list's ad slots mounted while its listings are replaced.
    const otherPageChanged =
      to.name !== 'tradeList' && to.query.page !== from.query.page

    if (
      from.name &&
      to.name &&
      (to.name !== from.name || otherPageChanged)
    ) {
      const gs = useGlobalStore(store)
      gs.reloadAdKey++
    }
  })

  return Router
})
