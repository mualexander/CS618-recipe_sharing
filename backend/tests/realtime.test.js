import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { io as connect } from 'socket.io-client'
import { useTestApp } from './helpers.js'
import { createSocketServer } from '../src/socket.js'
import { attachIo } from '../src/realtime.js'

const t = useTestApp()

describe('new recipe broadcast', () => {
  let io, url
  const clients = []

  before(async () => {
    const server = createServer(t.app)
    io = createSocketServer(server)
    await new Promise((resolve) => server.listen(0, resolve))
    url = `http://localhost:${server.address().port}`
  })

  after(async () => {
    clients.forEach((c) => c.close())
    attachIo(null)
    await io.close()
  })

  // Connects a client and collects the recipe:created events it receives.
  const join = async (token) => {
    const socket = connect(url, {
      auth: token ? { token } : {},
      forceNew: true,
      reconnection: false,
    })
    clients.push(socket)
    const received = []
    socket.on('recipe:created', (e) => received.push(e))
    await new Promise((resolve, reject) => {
      socket.once('connect', resolve)
      socket.once('connect_error', reject)
    })
    return received
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 150))

  test('reaches every connected user, including the author and visitors', async () => {
    const alice = await t.signup('alice')
    const bob = await t.signup('bob')
    const inboxes = [await join(alice.token), await join(bob.token), await join()]

    const recipe = await t.createRecipe(alice, { title: 'Broadcast stew' })
    await settle()

    for (const inbox of inboxes) {
      assert.equal(inbox.length, 1)
      assert.equal(inbox[0].title, 'Broadcast stew')
      assert.equal(inbox[0].recipeId, recipe._id)
      assert.equal(inbox[0].author.username, 'alice')
      assert.equal(inbox[0].author.password, undefined)
    }
  })

  test('is not sent for rejected recipes, or for edits', async () => {
    const alice = await t.signup('alice')
    const inbox = await join()
    await t.api().post('/api/v1/recipes').set(alice.auth).send({ title: '' }).expect(400)
    await t.api().post('/api/v1/recipes').send({ title: 'Anonymous' }).expect(401)
    await settle()
    assert.equal(inbox.length, 0)

    const recipe = await t.createRecipe(alice)
    await t
      .api()
      .patch(`/api/v1/recipes/${recipe._id}`)
      .set(alice.auth)
      .send({ title: 'Renamed' })
      .expect(200)
    await settle()
    assert.equal(inbox.length, 1)
  })
})
