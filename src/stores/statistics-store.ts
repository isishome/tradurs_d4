import { defineStore } from 'pinia'
import type { LocationQuery } from 'vue-router'
import { statisticsFilters, type TradeSnapshot } from 'src/common/trade-statistics'

export const useStatisticsStore = defineStore('statistics', {
  state: () => ({
    data: null as TradeSnapshot | null,
    request: 0,
    loading: false,
    failed: false,
    key: ''
  }),
  actions: {
    async load(query: LocationQuery) {
      const params = statisticsFilters(query)
      const request = ++this.request
      const key = JSON.stringify(params)
      // Keep the current view mounted during a periodic refresh of the same filters.
      if (this.key !== key) this.data = null
      this.key = key
      this.failed = false
      this.loading = true
      try {
        const result = await this.$api.get<TradeSnapshot>('/d4/trade-statistics', {
          params, timeout: 5000
        })
        if (request === this.request) this.data = result.data
      } catch {
        if (request === this.request) {
          if (this.data) this.data.stale = true
          else this.failed = true
        }
      } finally {
        if (request === this.request) this.loading = false
      }
    }
  }
})
