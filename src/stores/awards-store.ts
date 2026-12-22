import { defineStore } from 'pinia'
import type { Awards } from './item-store'

type Status = 'published' | 'pending' | 'delayed'
type Period = { weekStart: string; weekEnd: string; status: Status }
type AwardsResponse = (Period & { count: number }) | (Partial<Period> & Awards)

export const categories = ['highPriced', 'bestManners', 'mostSold', 'mostPurchased'] as const

export function nextAwardsBoundary(now: number) {
  const date = new Date(now)
  const daysSinceMonday = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() + 7 - daysSinceMonday)
  return date.setUTCHours(0, 0, 0, 0)
}

export const useAwardsStore = defineStore('awards', {
  state: () => ({
    request: 0,
    count: 0,
    weekStart: '',
    weekEnd: '',
    status: 'loading' as Status | 'loading' | 'error',
    data: null as Awards | null
  }),
  actions: {
    clear() {
      this.request++
      this.count = 0
      this.weekStart = ''
      this.weekEnd = ''
      this.status = 'loading'
      this.data = null
    },
    async load(detail: boolean) {
      const request = ++this.request
      if (!detail) this.data = null
      if (this.status === 'error' || (detail && !this.data && this.count > 0)) {
        this.status = 'loading'
      }
      try {
        const { data } = await this.$api.get<AwardsResponse>('/d4/awards', {
          params: detail ? undefined : { summary: 1 },
          timeout: 5000
        })
        if (request !== this.request) return
        const rows = 'highPriced' in data ? data : null
        const count = 'count' in data
          ? data.count
          : categories.reduce((n, key) => n + data[key].length, 0)
        // A pre-cutover API only has the four arrays. Empty arrays alone
        // cannot tell us whether the week was successfully published.
        this.status = data.status ?? (count ? 'published' : 'delayed')
        this.weekStart = data.weekStart ?? ''
        this.weekEnd = data.weekEnd ?? ''
        this.count = this.status === 'published' ? count : 0
        this.data = detail && this.count ? rows : null
      } catch {
        if (request !== this.request) return
        this.clear()
        this.status = 'error'
      }
    }
  }
})
