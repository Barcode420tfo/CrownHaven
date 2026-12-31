import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWhatsAppWorker } from '../whatsapp.ts'

test('saves one request on simultaneous retries and prepares both WhatsApp messages', { timeout: 15000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'crown-haven-test-'))
  const databasePath = join(directory, 'bookings.sqlite')
  const child = execFile(process.execPath, ['server.ts'], {
    env: { ...process.env, PORT: '0', HOST: '127.0.0.1', BOOKING_DB: databasePath,
      STAFF_USERNAME: 'test', STAFF_PASSWORD: 'test-password', WHATSAPP_ACCESS_TOKEN: '',
      PUBLIC_SITE_ORIGIN: 'https://crownhaven-virid.vercel.app' },
  })
  t.after(async () => {
    child.kill()
    if (child.exitCode === null && child.signalCode === null) await once(child, 'exit')
    await rm(directory, { recursive: true, force: true })
  })
  const [output] = await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(([code]) => { throw new Error('Server exited with code ' + code) }),
  ])
  const port = output.toString().match(/listening on port (\d+)/)?.[1]
  assert.ok(port)
  const url = 'http://127.0.0.1:' + port
  const date = offset => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)
  const form = new URLSearchParams({
    key: randomUUID(), name: 'Sample', phone: '08012345678', arrival: date(3),
    departure: date(5), guests: '1', contact: 'yes',
  })
  const submit = () => fetch(url + '/requests', { method: 'POST', body: form })
  const home = await fetch(url)
  assert.equal(home.status, 200)
  const homeHtml = await home.text()
  assert.match(homeHtml, /Request a stay/)
  assert.match(homeHtml, /class="section-intro apartment-intro"><h2>EXPLORE OUR APARTMENT<\/h2>/)
  assert.match(homeHtml, /\/site\.css\?v=2/)
  for (const [asset, type] of [['/booking.js', 'text/javascript'], ['/site.css', 'text/css']]) {
    const response = await fetch(url + asset)
    assert.equal(response.status, 200)
    assert.ok(response.headers.get('content-type').startsWith(type))
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.ok((await response.text()).length > 0)
  }
  form.delete('contact')
  assert.equal((await submit()).status, 422)
  form.set('contact', 'yes')

  const crossSiteHeaders = { 'Sec-Fetch-Site': 'cross-site', Origin: 'https://unrelated.example' }
  assert.equal((await fetch(url + '/requests', { method: 'POST', headers: crossSiteHeaders, body: form })).status, 403)
  assert.equal((await fetch(url + '/requests', { method: 'POST', headers: {
    ...crossSiteHeaders, Origin: 'https://crownhaven-virid.vercel.app',
  }, body: form })).status, 200)

  const replies = await Promise.all([submit(), submit()])
  assert.deepEqual(replies.map(reply => reply.status), [200, 200])
  const [first, replay] = await Promise.all(replies.map(reply => reply.text()))
  const reference = first.match(/CH-[0-9A-F]{12}/)?.[0]
  assert.ok(reference)
  assert.ok(replay.includes(reference))
  assert.ok(first.includes('https://wa.me/2349061502639?text='))
  assert.ok(first.includes(reference))
  form.set('guests', '2')
  assert.equal((await submit()).status, 409)
  assert.equal((await fetch(url + '/staff')).status, 401)
  const staff = await fetch(url + '/staff', {
    headers: { Authorization: 'Basic ' + Buffer.from('test:test-password').toString('base64') },
  })
  assert.match(await staff.text(), /₦100,000/)

  const database = new DatabaseSync(databasePath)
  t.after(() => database.close())
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM bookings').get().count, 1)
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM notifications').get().count, 2)

  const calls = []
  const worker = createWhatsAppWorker(database, {
    WHATSAPP_GRAPH_VERSION: 'v1.0', WHATSAPP_PHONE_NUMBER_ID: '123',
    WHATSAPP_ACCESS_TOKEN: 'test-token', WHATSAPP_STAFF_TEMPLATE: 'staff_notice',
    WHATSAPP_GUEST_TEMPLATE: 'guest_receipt',
  }, async (url, request) => {
    calls.push({ url, message: JSON.parse(request.body) })
    return Response.json({ messages: [{ id: 'fake-message-' + calls.length }] })
  })
  await worker.run()
  await worker.run()
  assert.equal(calls.length, 2)
  assert.deepEqual(calls.map(({ message }) => [message.to, message.template.name]), [
    ['2349061502639', 'staff_notice'], ['2348012345678', 'guest_receipt'],
  ])
  assert.ok(calls.every(({ message }) => message.template.components[0].parameters[0].text === reference))
  assert.equal(database.prepare("SELECT COUNT(*) AS count FROM notifications WHERE status = 'accepted'").get().count, 2)
})
