import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { useTestApp } from './helpers.js'

const t = useTestApp()

async function seed() {
  const alice = await t.signup('alice')
  const bob = await t.signup('bob')
  const carol = await t.signup('carol')
  const soup = await t.createRecipe(alice, { title: 'Soup', tags: ['dinner'] })
  const salad = await t.createRecipe(alice, { title: 'Salad', tags: ['dinner', 'healthy'] })
  const toast = await t.createRecipe(bob, { title: 'Toast', tags: ['breakfast'] })

  const like = (u, r) => t.api().put(`/api/v1/recipes/${r._id}/like`).set(u.auth)
  const rate = (u, r, value) =>
    t.api().put(`/api/v1/recipes/${r._id}/rating`).set(u.auth).send({ value })

  await Promise.all([like(bob, soup), like(carol, soup), like(carol, salad), like(alice, toast)])
  await Promise.all([rate(bob, soup, 5), rate(carol, soup, 4), rate(carol, salad, 3)])
  return { alice, bob, carol, soup, salad, toast }
}

describe('analytics', () => {
  test('site analytics ranks recipes, authors, and tags', async () => {
    await seed()
    const { body } = await t.api().get('/api/v1/analytics/site?days=7')

    assert.equal(body.totals.recipes, 3)
    assert.equal(body.totals.likes, 4)
    assert.equal(body.topLiked[0].recipe.title, 'Soup')
    assert.equal(body.topLiked[0].likes, 2)
    assert.equal(body.topLiked[0].recipe.author.username, 'alice')
    assert.equal(body.trending[0].recipe.title, 'Soup')

    // Salad has only one rating, below the minimum, so only Soup qualifies.
    assert.equal(body.topRated.length, 1)
    assert.equal(body.topRated[0].avg, 4.5)

    assert.equal(body.topAuthors[0].author.username, 'alice')
    assert.equal(body.topAuthors[0].likes, 3)
    assert.equal(body.popularTags[0].tag, 'dinner')

    assert.equal(body.activity.likes.length, 7)
    assert.equal(body.activity.likes.at(-1).count, 4)
  })

  test('user analytics covers only the caller’s recipes', async () => {
    const { alice } = await seed()
    const { body } = await t.api().get('/api/v1/analytics/me').set(alice.auth)

    assert.equal(body.totals.recipes, 2)
    assert.equal(body.totals.likes, 3)
    assert.equal(body.totals.ratingCount, 3)
    assert.equal(body.totals.ratingAvg, 4)
    assert.deepEqual(
      body.perRecipe.map((r) => r.title),
      ['Soup', 'Salad'],
    )
    assert.deepEqual(
      body.ratingDistribution.map((d) => d.count),
      [0, 0, 1, 1, 1],
    )
    assert.equal(body.topFans[0].user.username, 'carol')
  })

  test('per-recipe analytics include views over time, for the author only', async () => {
    const { alice, bob, soup } = await seed()
    await t.api().post(`/api/v1/recipes/${soup._id}/views`)
    await t.api().post(`/api/v1/recipes/${soup._id}/views`)
    await t.api().post(`/api/v1/recipes/${soup._id}/views`).set(bob.auth)

    const url = `/api/v1/recipes/${soup._id}/analytics?days=3`
    const { body } = await t.api().get(url).set(alice.auth).expect(200)
    assert.equal(body.recipe.title, 'Soup')
    assert.equal(body.recipe.stats.views, 3)
    assert.equal(body.viewsPerDay.length, 3)
    assert.equal(body.viewsPerDay.at(-1).count, 3)
    assert.equal(body.likesPerDay.at(-1).count, 2)
    assert.deepEqual(
      body.ratingDistribution.map((d) => d.count),
      [0, 0, 0, 1, 1],
    )

    await t.api().get(url).set(bob.auth).expect(403)
    await t.api().get(url).expect(401)
  })

  test('views skip the author and repeat visits by the same user', async () => {
    const { alice, bob, soup } = await seed()
    const view = (u) => {
      const req = t.api().post(`/api/v1/recipes/${soup._id}/views`)
      return (u ? req.set(u.auth) : req).expect(200)
    }
    const before = await t.api().get(`/api/v1/recipes/${soup._id}`)

    assert.equal((await view(alice)).body.counted, false)
    assert.equal((await view(bob)).body.counted, true)
    assert.equal((await view(bob)).body.counted, false)
    assert.equal((await view()).body.counted, true)

    const after = await t.api().get(`/api/v1/recipes/${soup._id}`)
    assert.equal(after.body.stats.views, 2)
    // A view is not an edit.
    assert.equal(after.body.updatedAt, before.body.updatedAt)

    const list = await t.api().get('/api/v1/recipes?sort=views')
    assert.equal(list.body.items[0].title, 'Soup')
  })

  test('deleting a recipe removes its views from analytics', async () => {
    const { alice, soup } = await seed()
    await t.api().post(`/api/v1/recipes/${soup._id}/views`)
    await t.api().delete(`/api/v1/recipes/${soup._id}`).set(alice.auth).expect(204)
    const { body } = await t.api().get('/api/v1/analytics/me').set(alice.auth)
    assert.equal(body.totals.recipes, 1)
    assert.equal(body.totals.views, 0)
    assert.equal(
      body.viewsPerDay.reduce((n, d) => n + d.count, 0),
      0,
    )
  })

  test('my analytics require a login; an empty account gets zeros', async () => {
    await t.api().get('/api/v1/analytics/me').expect(401)
    const dave = await t.signup('dave')
    const { body } = await t.api().get('/api/v1/analytics/me?days=1000').set(dave.auth)
    assert.equal(body.window.days, 365)
    assert.equal(body.totals.recipes, 0)
    assert.equal(body.likesPerDay.length, 365)
    assert.deepEqual(body.topFans, [])
  })

  test('rejects an invalid timezone', async () => {
    const res = await t.api().get('/api/v1/analytics/site?tz=Not/AZone')
    assert.equal(res.status, 400)
  })
})
