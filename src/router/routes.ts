import { RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/:lang([^/]{2})?',
    component: () => import('layouts/MainLayout.vue'),
    props: true,
    children: [
      {
        name: 'tradeList',
        path: '',
        component: () => import('pages/IndexPage.vue')
      },
      {
        name: 'itemInfo',
        path: 'item/:itemid([1-9]\\d*)',
        component: () => import('pages/ItemPage.vue'),
        props: true
      },
      {
        name: 'statistics',
        path: 'statistics',
        component: () => import('pages/TradeStatisticsPage.vue')
      },
      {
        name: 'awards',
        path: 'awards',
        component: () => import('pages/AwardsPage.vue')
      },
      {
        name: 'knowledgeRuneword',
        path: 'knowledge/runewords/:runeword?',
        component: () => import('pages/RunewordKnowledgePage.vue')
      },
      {
        name: 'knowledgeRuneRecipe',
        path: 'knowledge/rune-recipes/:recipe?',
        component: () => import('pages/RuneUpgradeKnowledgePage.vue')
      },
      {
        name: 'messages',
        path: 'messages',
        component: () => import('pages/MessagesPage.vue'),
        meta: {
          requireAuth: true
        }
      },
      {
        name: 'blocks',
        path: 'blocks',
        component: () => import('pages/BlocksPage.vue'),
        meta: {
          requireAuth: true
        }
      },
      {
        name: 'history',
        path: 'history',
        component: () => import('pages/HistoryPage.vue'),
        meta: {
          requireAuth: true
        }
      },
      {
        name: 'support',
        path: 'support/:section([a-z]{0,})?',
        component: () => import('pages/SupportPage.vue')
      },
      // {
      //   name: 'dev',
      //   path: 'dev',
      //   meta: {
      //     onlyDev: true
      //   },
      //   redirect: { name: 'devAffix' },
      //   children: [
      //     {
      //       name: 'devAffix',
      //       path: 'affix',
      //       component: () => import('pages/dev/AffixPage.vue')
      //     }
      //   ]
      // },
      // {
      //   name: 'test',
      //   path: 'test',
      //   component: () => import('pages/TestPage.vue'),
      //   props: true
      // },
    ]
  },

  // Always leave this as last one,
  // but you can also remove it
  {
    name: 'pnf',
    path: '/:catchAll(.*)*',
    component: () => import('pages/PageNotFound.vue')
  },
  {
    name: 'ftc',
    path: '/:catchAll(.*)*',
    component: () => import('pages/FailedToConnection.vue')
  }
]

export default routes
