import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { useTestApp } from './helpers.js'
import { backfillStats } from '../src/services/social.js'

const t = useTestApp()

// Recipes are created in this order, so "recent" is the reverse of it.
// Likes: banana 2, Apple 1, cherry 1, apricot 0, Zucchini 0.
async function seed() {
  const alice = await t.signup('alice')
  const bob = await t.signup('bob')
  const carol = await t.signup('carol')
  const r = {}
  for (const title of ['cherry', 'Zucchini', 'banana', 'Apple', 'apricot']) {
    r[title] = await t.createRecipe(alice, { title })
    // Distinct creation times keep the "recent" order deterministic.
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  const like = (u, title) => t.api().put(`/api/v1/recipes/${r[title]._id}/like`).set(u.auth)
  await like(bob, 'banana')
  await like(carol, 'banana')
  await like(bob, 'Apple')
  await like(carol, 'cherry')
  return { alice }
}

const titles = async (query) => {
  const res = await t.api().get(`/api/v1/recipes?${query}`).expect(200)
  return res.body.items.map((i) => i.title)
}

describe('recipe sorting', () => {
  test('by likes, most first, with ties in alphabetical order', async () => {
    await seed()
    const expected = ['banana', 'Apple', 'cherry', 'apricot', 'Zucchini']
    assert.deepEqual(await titles('sort=likes'), expected)
    assert.deepEqual(await titles('sort=likes&order=desc'), expected)
  })

  test('by likes, fewest first, ties still A–Z', async () => {
    await seed()
    assert.deepEqual(await titles('sort=likes&order=asc'), [
      'apricot',
      'Zucchini',
      'Apple',
      'cherry',
      'banana',
    ])
  })

  test('alphabetical ignores case, in either direction', async () => {
    await seed()
    const az = ['Apple', 'apricot', 'banana', 'cherry', 'Zucchini']
    assert.deepEqual(await titles('sort=title'), az)
    assert.deepEqual(await titles('sort=title&order=desc'), [...az].reverse())
  })

  test('most recent first by default, oldest first on request', async () => {
    await seed()
    const created = ['cherry', 'Zucchini', 'banana', 'Apple', 'apricot']
    assert.deepEqual(await titles(''), [...created].reverse())
    assert.deepEqual(await titles('sort=recent'), [...created].reverse())
    assert.deepEqual(await titles('sort=recent&order=asc'), created)
  })

  test('sorting applies to an author’s recipe list too', async () => {
    const { alice } = await seed()
    assert.deepEqual(await titles(`author=${alice.user._id}&sort=likes&order=asc&limit=2`), [
      'apricot',
      'Zucchini',
    ])
  })

  test('older sort names still work; unknown values fall back safely', async () => {
    await seed()
    assert.deepEqual(await titles('sort=newest'), await titles('sort=recent'))
    assert.deepEqual(await titles('sort=oldest'), await titles('sort=recent&order=asc'))
    assert.deepEqual(await titles('sort=popular'), await titles('sort=likes'))
    assert.deepEqual(await titles('sort=bogus'), await titles('sort=recent'))
    assert.deepEqual(await titles('sort=constructor'), await titles('sort=recent'))
    assert.deepEqual(await titles('sort=likes&order=sideways'), await titles('sort=likes'))
  })

  test('recipes saved without counts are filled in and sort as zero likes', async () => {
    const { alice } = await seed()
    // A recipe from before counters existed: no stats field at all.
    const old = new Date('2026-01-01T00:00:00Z')
    await mongoose.connection.db.collection('recipes').insertOne({
      title: 'Blueberry sauce',
      author: new mongoose.Types.ObjectId(String(alice.user._id)),
      ingredients: [{ name: 'blueberries' }],
      tags: [],
      createdAt: old,
      updatedAt: old,
    })

    assert.equal(await backfillStats(), 1)
    assert.equal(await backfillStats(), 0)

    const res = await t.api().get('/api/v1/recipes?sort=likes').expect(200)
    assert.deepEqual(
      res.body.items.map((i) => i.title),
      ['banana', 'Apple', 'cherry', 'apricot', 'Blueberry sauce', 'Zucchini'],
    )
    const filled = res.body.items.find((i) => i.title === 'Blueberry sauce')
    assert.equal(filled.stats.likes, 0)
    // Filling in counts is not an edit.
    assert.equal(filled.updatedAt, old.toISOString())
  })
})
