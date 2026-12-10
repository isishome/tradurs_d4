import { defineRouter as route } from '#q-app'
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
import { initMessenger } from 'src/sockets/messenger'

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

      return savedPosition || { left: 0, top: 0 }
    },
    routes,

    // Leave this as is and make changes in quasar.conf.js instead!
    // quasar.conf.js -> build -> vueRouterMode
    // quasar.conf.js -> build -> publicPath
    history: createHistory(import.meta.env.QUASAR_VUE_ROUTER_BASE)
  })

  Router.beforeEach(async (to) => {
    const lang = to.params.lang || 'ko'

    const gs = useGlobalStore(store)
    const as = useAccountStore(store)
    const is = useItemStore(store)
    as.$api.defaults.headers.common['Accept-Language'] = lang
    const onlyDev = !!to.matched.some((m) => m.meta.onlyDev)
    const requireAuth = !!to.matched.some((m) => m.meta.requireAuth)

    if (as.signed === null && !['pnf', 'ftc'].includes(to.name as string)) {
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

    if (
      ((to.params.lang?.length === 2 &&
        !gs.localeOptions
          .map((lo) => lo.value)
          .includes(to.params.lang as string)) ||
        (onlyDev && prod)) &&
      to.name !== 'pnf'
    )
      return { name: 'pnf' }

    if (requireAuth && !as.info.id)
      return { name: 'tradeList', params: { lang: to.params.lang ?? null } }

    if (
      !!as.info.id &&
      as.messenger === null &&
      !['pnf', 'ftc'].includes(to.name as string)
    ) {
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
