import { engagement } from './engagement.ts'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { StaffRow, Room } from './types.ts'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createReadStream, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { getBookingInput, hero, roomShowcase, tourSection, propertyServices, locationSection, page, renderStaff, submissionForm } from './views.ts'
import { createWhatsAppWorker } from './whatsapp.ts'

process.umask(0o077)
const databasePath = process.env.BOOKING_DB === ':memory:'
  ? ':memory:' : resolve(process.env.BOOKING_DB || './data/bookings.sqlite')
if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true, mode: 0o700 })
const database = new DatabaseSync(databasePath)
database.exec('PRAGMA busy_timeout = 5000')
const journalMode = database.prepare('PRAGMA journal_mode').get() as { journal_mode: string }
if (journalMode.journal_mode.toLowerCase() !== 'wal') database.exec('PRAGMA journal_mode = WAL')
database.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS bookings (
    reference TEXT PRIMARY KEY,
    submission_key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    room TEXT NOT NULL,
    arrival TEXT NOT NULL,
    departure TEXT NOT NULL,
    guests INTEGER NOT NULL,
    subtotal_kobo INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS notifications (
    booking_reference TEXT NOT NULL REFERENCES bookings(reference),
    audience TEXT NOT NULL CHECK (audience IN ('staff', 'guest')),
    status TEXT NOT NULL DEFAULT 'queued',
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt INTEGER NOT NULL DEFAULT 0,
    provider_id TEXT,
    error_code TEXT,
    PRIMARY KEY (booking_reference, audience)
  );
`)

const rooms: Room[] = JSON.parse(readFileSync(new URL('./rooms.json', import.meta.url), 'utf8')).filter((room: Room) => room.published !== false)
const pictures = new URL('./pictures/', import.meta.url)
const imageTypes: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', avif: 'image/avif' }
function heroPictures() {
  const files = readdirSync(pictures, { withFileTypes: true }).filter(file => file.isFile())
  function select(stem: string) {
    for (const ext of Object.keys(imageTypes)) {
      const file = files.find(entry => entry.name.toLowerCase() === stem + '.' + ext)
      if (file) return '/pictures/' + file.name
    }
  }
  return { photo: select('hero') || '/pictures/Kitchen3.avif', portrait: select('hero-mobile') }
}
const assets = new Map([
  ['/site.css', 'text/css; charset=utf-8'],
  ['/booking.js', 'text/javascript; charset=utf-8'],
])
if (process.argv.includes('--dev')) {
  const { build } = await import('vite')
  const watcher = await build({ configLoader: 'native', build: { watch: {} } })
  if ('on' in watcher) await new Promise<void>((resolve, reject) => watcher.on('event', event => {
    if (event.code === 'END') resolve()
    if (event.code === 'ERROR') reject(event.error)
  }))
}
const handleEngagement = engagement(database)
const worker = createWhatsAppWorker(database, process.env)
const staffWhatsApp = process.env.WHATSAPP_STAFF_NUMBER || '2349061502639'

function saveBooking(input: ReturnType<typeof getBookingInput>["input"]) {
  database.exec('BEGIN IMMEDIATE')
  try {
    let booking = database.prepare('SELECT * FROM bookings WHERE submission_key = ?').get(input.key)
    if (booking) {
      if ((['name', 'phone', 'room', 'arrival', 'departure', 'guests'] as const).some(field => booking![field] !== input[field])) {
        database.exec('COMMIT')
        return null
      }
    } else {
      const reference = 'CH-' + randomBytes(6).toString('hex').toUpperCase()
      database.prepare(`
        INSERT INTO bookings VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(reference, input.key, input.name, input.phone, input.room, input.arrival, input.departure,
        input.guests, input.subtotalKobo, new Date().toISOString())
      database.prepare(`
        INSERT INTO notifications (booking_reference, audience) VALUES (?, 'staff'), (?, 'guest')
      `).run(reference, reference)
      booking = { reference }
    }
    database.exec('COMMIT')
    return booking
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

function send(response: ServerResponse, status: number, body: string | Buffer, type = 'text/html; charset=utf-8') {
  const cacheControl = type.startsWith('text/html') || type.startsWith('text/css') || type.startsWith('text/javascript')
    ? 'no-store' : 'public, max-age=86400, stale-while-revalidate=604800'
  response.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': cacheControl,
    'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(body)
}

async function readForm(request: IncomingMessage) {
  let body = ''
  request.setEncoding('utf8')
  for await (const chunk of request) {
    body += chunk
    if (Buffer.byteLength(body) > 8192) return null
  }
  return new URLSearchParams(body)
}

function isStaff(request: IncomingMessage) {
  const { STAFF_USERNAME, STAFF_PASSWORD } = process.env
  if (!STAFF_USERNAME || !STAFF_PASSWORD) return false
  const expected = Buffer.from('Basic ' + Buffer.from(STAFF_USERNAME + ':' + STAFF_PASSWORD).toString('base64'))
  const actual = Buffer.from(request.headers.authorization || '')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url || "/", 'http://localhost').pathname
    if (request.method === 'GET' && path === '/robots.txt') return send(response, 200, 'User-agent: *\nAllow: /\nDisallow: /staff\nDisallow: /requests\nSitemap: /sitemap.xml\n', 'text/plain; charset=utf-8')
    if (request.method === 'GET' && path === '/sitemap.xml') {
      const protocol = request.headers['x-forwarded-proto'] === 'http' ? 'http' : 'https'
      const host = (request.headers.host || 'localhost:3000').replace(/[^a-zA-Z0-9.:-]/g, '')
      return send(response, 200, `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${protocol}://${host}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url></urlset>`, 'application/xml; charset=utf-8')
    }
    if (request.method === 'GET' && path === '/llms.txt') return send(response, 200, '# Crown Haven Apartment\n\n> Crown Haven Apartment is a furnished apartment stay at 39 Durosimi Street, Shomolu, Lagos, Nigeria.\n\n## Business facts\n- Rooms: furnished rooms for quiet stays\n- Rate: ₦50,000 per room per night; refundable caution fee applies\n- Booking: guests submit dates, guest count, name and WhatsApp number, then must send the pre-filled WhatsApp message to 09061502639\n- Follow-up: Crown Haven calls the guest to confirm availability; payment verification is not part of this phase\n- Phone / WhatsApp: 09061502639\n- Address: 39 Durosimi Street, Shomolu, Lagos\n\n## Pages\n- Home and booking: /\n- Location: /#location\n- Rooms: /#rooms\n', 'text/plain; charset=utf-8')
    if (request.method === 'GET' && (path === '/pictures/tour.m4v' || path === '/pictures/apartment-tour.mp4')) {
      const file = new URL(path.slice(1), import.meta.url)
      const size = statSync(file).size
      const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '')
      const start = range ? Number(range[1]) : 0
      const end = range && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
      if (start >= size || start > end) {
        response.writeHead(416, { 'Content-Range': `bytes */${size}` })
        return response.end()
      }
      response.writeHead(range ? 206 : 200, {
        'Content-Type': 'video/mp4', 'Content-Length': end - start + 1,
        'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=3600',
        ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
      })
      return createReadStream(file, { start, end }).pipe(response)
    }
    if (await handleEngagement(request, response, rooms.flatMap(room => [room.id, ...(room.media || []).filter(media => media.published).map(media => media.id)]), isStaff(request))) return
    const publicMedia = new Set(rooms.flatMap(room => (room.media || []).filter(media => media.published).flatMap(media => [media.url, media.poster, media.captions].filter(Boolean))))
    for (const file of ['DSC_3653.jpg', 'DSC_3669.jpg', 'DSC_3681.jpg']) publicMedia.add('/pictures/' + file)
    publicMedia.add('/pictures/crown-haven-logo.png')
    const { photo, portrait } = heroPictures()
    if (request.method === 'GET' && (publicMedia.has(path) || path === photo || path === portrait)) {
      const file = path.slice('/pictures/'.length)
      if (!path.startsWith('/pictures/') || !/^[a-zA-Z0-9 _.-]+$/.test(file) || file.startsWith('.')) return send(response, 404, 'Media not found.')
      const ext = file.split('.').pop()!.toLowerCase()
      const type = imageTypes[ext] || ({ mp4: 'video/mp4', webm: 'video/webm', vtt: 'text/vtt' } as Record<string, string>)[ext]
      if (!type) return send(response, 404, 'Media not found.')
      try { return send(response, 200, readFileSync(new URL(file, pictures)), type) }
      catch { return send(response, 404, 'Media not found.') }
    }
    if (request.method === 'GET' && path.startsWith('/rooms/')) {
      const room = rooms.find(room => (room.slug || room.id) === path.slice(7))
      if (!room) return send(response, 404, 'Room not found.')
      return send(response, 200, page(roomShowcase([room]) + submissionForm(rooms, randomUUID(), {room: room.id})))
    }
    const asset = assets.get(path)
    if (request.method === 'GET' && asset) return send(response, 200, readFileSync(new URL("./dist" + path, import.meta.url)), asset)
    if (request.method === 'GET' && path === '/') {
      const { photo, portrait } = heroPictures()
      const tour = readdirSync(pictures).includes('apartment-tour.mp4') ? tourSection() : ''
      return send(response, 200, page(hero(photo, portrait) + tour + roomShowcase(rooms) + propertyServices() + locationSection() + submissionForm(rooms, randomUUID())))
    }
    if (request.method === 'GET' && path === '/staff') {
      if (!process.env.STAFF_USERNAME || !process.env.STAFF_PASSWORD) return send(response, 404, 'Page not found.')
      if (!isStaff(request)) {
        response.setHeader('WWW-Authenticate', 'Basic realm="Crown Haven reservations"')
        return send(response, 401, 'Staff sign-in required.')
      }
      const bookings = database.prepare(`
        SELECT b.*, s.status AS staff_status, g.status AS guest_status
        FROM bookings b
        JOIN notifications s ON s.booking_reference = b.reference AND s.audience = 'staff'
        JOIN notifications g ON g.booking_reference = b.reference AND g.audience = 'guest'
        ORDER BY b.created_at DESC LIMIT 200
      `).all() as unknown as StaffRow[]
      return send(response, 200, renderStaff(bookings, worker.enabled))
    }
    if (request.method !== 'POST' || path !== '/requests') return send(response, 404, 'Page not found.')
    const allowedSite = process.env.PUBLIC_SITE_ORIGIN?.replace(/\/+$/, '')
    const submittedFromSite = Boolean(allowedSite && request.headers.origin === allowedSite)
    if (request.headers['sec-fetch-site'] === 'cross-site' && !submittedFromSite) return send(response, 403, 'Open the booking page to submit a request.')
    if (request.headers.origin && request.headers.origin !== `https://${request.headers.host}` &&
        request.headers.origin !== `http://${request.headers.host}` && !submittedFromSite) {
      return send(response, 403, 'Open the booking page to submit a request.')
    }
    if (request.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') {
      return send(response, 415, 'Use the booking form to submit a request.')
    }
    const form = await readForm(request)
    if (!form) return send(response, 413, 'The request is too large.')
    const { input, errors } = getBookingInput(form, rooms)
    if (errors.length) return send(response, 422, page(submissionForm(rooms, input.key, input, errors)))
    const booking = saveBooking(input)
    if (!booking) {
      return send(response, 409, page(submissionForm(rooms, input.key, input, [
        'This form already saved a request with different details. Open the booking page again to start a new request.',
      ])))
    }
    const whatsappMessage = `Hello Crown Haven, please check booking request ${booking.reference} for ${input.arrival} to ${input.departure}. Please call me to confirm availability.`
    const whatsappLink = `https://wa.me/${staffWhatsApp}?text=${encodeURIComponent(whatsappMessage)}`
    send(response, 200, page(`
      <section class="receipt" aria-labelledby="request-heading">
        <p class="receipt-eyebrow">One final step</p>
        <h2 id="request-heading" tabindex="-1" autofocus>Send your booking on WhatsApp</h2>
        <p class="receipt-id">Booking ID <strong>${booking.reference}</strong></p>
        <p>Your booking is not received by Crown Haven until you tap the button below and send the pre-filled WhatsApp message. This lets our team identify your request and call you to confirm availability.</p>
        <p><a class="whatsapp-send" href="${whatsappLink}" target="_blank" rel="noopener noreferrer">Send booking to Crown Haven on WhatsApp ↗</a></p>
        <p class="receipt-note">WhatsApp will open with your booking details already filled in. Please press <strong>Send</strong> in WhatsApp to complete your request.</p>
        <a href="/">Return to Crown Haven</a>
      </section>
    `))
    void worker.run()
  } catch (error) {
    console.error('Request failed:', error instanceof Error ? error.name : "unknown")
    if (!response.headersSent) send(response, 500, 'We could not complete the request. Please try again.')
    else response.end()
  }
})

setInterval(() => { void worker.run() }, 5000).unref()
const host = process.env.HOST || '127.0.0.1'
let port = Number(process.env.PORT || 3000)
server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE' && process.argv.includes('--dev') && port > 0 && port < 65535) {
    console.log(`Port ${port} is busy. Trying ${port + 1}.`)
    server.listen(++port, host)
    return
  }
  console.error(`Could not start Crown Haven on ${host}:${port}. ${error.message}`)
  process.exit(1)
})
server.once('listening', () => {
  const address = server.address() as import('node:net').AddressInfo
  const hostname = address.family === 'IPv6' ? `[${address.address}]` : address.address
  console.log(`Crown Haven listening on port ${address.port} — http://${hostname}:${address.port}/`)
})
server.listen(port, host)
