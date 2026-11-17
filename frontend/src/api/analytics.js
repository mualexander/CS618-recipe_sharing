import { api } from './client.js'

// Day buckets are computed in the viewer's own timezone.
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone

export const siteAnalytics = (days) => api('/analytics/site', { query: { days, tz } })
export const myAnalytics = (days) => api('/analytics/me', { query: { days, tz } })
export const recipeAnalytics = (id, days) =>
  api(`/recipes/${id}/analytics`, { query: { days, tz } })
export const trackView = (id) => api(`/recipes/${id}/views`, { method: 'POST' })
