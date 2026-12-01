import type { Item } from 'src/types/item'

export async function loadInitialTrade(
  catalog: Promise<void>,
  items: Promise<Item[]>,
  reward: Promise<Item[]>
) {
  const recommendation = reward.then(rows => rows[0], () => undefined)
  const [, list] = await Promise.all([catalog, items])
  return { items: list, recommendation }
}
