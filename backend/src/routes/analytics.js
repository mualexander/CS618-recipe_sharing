import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { siteAnalytics, userAnalytics } from '../services/analytics.js'

export const analyticsRouter = Router()

analyticsRouter.get('/site', async (req, res) => {
  res.json(await siteAnalytics(req.query))
})

analyticsRouter.get('/me', requireAuth, async (req, res) => {
  res.json(await userAnalytics(req.auth.sub, req.query))
})
