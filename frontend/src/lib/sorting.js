// Sort choices for recipe lists. Each has a default direction; the order
// labels describe what comes first. The server breaks ties A–Z by title.
export const SORT_OPTIONS = {
  likes: {
    label: 'By likes',
    defaultOrder: 'desc',
    orders: { desc: 'Most liked first', asc: 'Least liked first' },
  },
  title: {
    label: 'Alphabetical',
    defaultOrder: 'asc',
    orders: { asc: 'A to Z', desc: 'Z to A' },
  },
  recent: {
    label: 'Most recent',
    defaultOrder: 'desc',
    orders: { desc: 'Newest first', asc: 'Oldest first' },
  },
}

// Sort names used by earlier versions, so old links still land somewhere sensible.
const LEGACY = {
  newest: ['recent', 'desc'],
  oldest: ['recent', 'asc'],
  popular: ['likes', 'desc'],
}

// Reads { sort, order } from URL search params, falling back to defaults.
export function readSort(params) {
  let sort = params.get('sort') ?? 'recent'
  let order = params.get('order')
  if (Object.hasOwn(LEGACY, sort)) {
    const [mapped, legacyOrder] = LEGACY[sort]
    sort = mapped
    order ??= legacyOrder
  }
  if (!Object.hasOwn(SORT_OPTIONS, sort)) sort = 'recent'
  const option = SORT_OPTIONS[sort]
  if (!Object.hasOwn(option.orders, order)) order = option.defaultOrder
  return { sort, order }
}

// URL values for a sort, leaving defaults out to keep links short.
export function sortParams({ sort, order }) {
  return {
    sort: sort === 'recent' ? '' : sort,
    order: order === SORT_OPTIONS[sort].defaultOrder ? '' : order,
  }
}
