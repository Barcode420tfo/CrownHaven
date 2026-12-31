import type { Room, StaffRow } from './types.ts'
import { randomUUID } from 'node:crypto'

const nightlyRateKobo = 5_000_000
const dayMs = 86_400_000
const lagosDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' })
const formatMoney = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 0 })
const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const html = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => entities[char])
const money = (kobo: number) => '₦' + formatMoney.format(kobo / 100)
const datePattern = /^\d{4}-\d{2}-\d{2}$/
const dateStamp = (value: string) => {
  if (!datePattern.test(value)) return NaN
  const stamp = Date.parse(value)
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === value ? stamp : NaN
}

export function getBookingInput(form: URLSearchParams, rooms: Room[]) {
  const requestedKey = form.get('key') || ''
  const keyValid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedKey)
  const errors = []
  const roomId = form.get('room') || ''
  const room = rooms.find(item => item.id === roomId)
  const guestValue = form.get('guests') || ''
  const guests = Number(guestValue)
  const name = (form.get('name') || '').trim()
  const enteredPhone = (form.get('phone') || '').trim()
  const compactPhone = enteredPhone.replace(/[\s().-]/g, '')
  const phone = /^0[789]\d{9}$/.test(compactPhone) ? '+234' + compactPhone.slice(1) :
    /^234[789]\d{9}$/.test(compactPhone) ? '+' + compactPhone : compactPhone
  const arrival = form.get('arrival') || ''
  const departure = form.get('departure') || ''
  const start = dateStamp(arrival)
  const end = dateStamp(departure)
  const nights = (end - start) / dayMs

  if (!keyValid) errors.push('Please review and submit this booking form again.')
  if (rooms.length && !room) errors.push('Select a room.')
  if (!Number.isFinite(start) || arrival < lagosDate.format(new Date())) errors.push('Choose a check-in date today or later.')
  if (!Number.isFinite(end) || !(nights > 0)) errors.push('Choose a check-out date after check-in.')
  if (!/^\d+$/.test(guestValue) || !Number.isSafeInteger(guests) || guests < 1 || (room && guests > room.capacity)) {
    errors.push(room ? 'Enter a guest count within the selected room’s capacity.' : 'Enter a positive whole number of guests.')
  }
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) errors.push('Enter your first name.')
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) errors.push('Enter your WhatsApp number, including the country code for an international number.')
  if (form.get('contact') !== 'yes') errors.push('Agree to the WhatsApp message and follow-up call to continue.')

  return {
    errors,
    input: {
      key: keyValid ? requestedKey : randomUUID(), name, phone, room: room?.id || '',
      arrival, departure, guests: errors.length ? guestValue : guests,
      subtotalKobo: nights * nightlyRateKobo, contact: form.get('contact') === 'yes',
    },
  }
}

export function hero(photo?: string, portrait?: string) {
  const image = photo || portrait
  return `<section class="hero" aria-labelledby="hero-title">
    ${image ? `<picture>
      ${portrait ? `<source media="(max-width: 767px)" srcset="${html(portrait)}">` : ''}
      <img src="${html(image)}" alt="" fetchpriority="high">
    </picture>` : ''}
    <div class="hero-copy">
      <p class="location">SHOMOLU, LAGOS</p>
      <h1 id="hero-title">Your own quiet room</h1>
      <p class="rate">₦50,000 per room per night</p>
      <p>A refundable caution fee applies.</p>
      <a class="hero-book" href="#request">Book your stay</a>
    </div>
  </section>`
}

export function page(content: string) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="description" content="Crown Haven Apartment offers furnished rooms in Shomolu, Lagos, for quiet stays at ₦50,000 per room per night. Request availability by WhatsApp.">
  <meta name="robots" content="index,follow,max-image-preview:large">
  <meta name="theme-color" content="#191815">
  <link rel="icon" type="image/png" href="/pictures/crown-haven-logo.png">
  <link rel="canonical" href="/">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Crown Haven Apartment">
  <meta property="og:title" content="Crown Haven Apartment | Furnished rooms in Shomolu, Lagos">
  <meta property="og:description" content="A quiet furnished apartment stay in Shomolu, Lagos. Request availability and receive a follow-up call.">
  <meta property="og:url" content="/">
  <meta property="og:image" content="/pictures/Kitchen3.avif">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="Crown Haven Apartment | Shomolu, Lagos">
  <meta name="twitter:description" content="Furnished rooms for quiet stays in Shomolu, Lagos. Request availability by WhatsApp.">
  <meta name="twitter:image" content="/pictures/Kitchen3.avif">
  <title>Crown Haven Apartment | Shomolu, Lagos</title>
  <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'LodgingBusiness', name: 'Crown Haven Apartment', description: 'Furnished apartment rooms for quiet stays in Shomolu, Lagos.', telephone: '+2349061502639', priceRange: '₦50,000 per room per night', address: { '@type': 'PostalAddress', streetAddress: '39 Durosimi Street', addressLocality: 'Shomolu', addressRegion: 'Lagos', addressCountry: 'NG' }, image: ['/pictures/Kitchen3.avif', '/pictures/DSC_3653.jpg', '/pictures/DSC_3669.jpg'], makesOffer: { '@type': 'Offer', price: '50000', priceCurrency: 'NGN', description: 'Furnished room per night' } })}</script>
  <link rel="stylesheet" href="/site.css?v=2">
  <script type="module" src="/booking.js" defer></script>
</head>
<body>
  <p class="announcement">Ask about discounts for extended stays</p>
  <header class="navigation">
    <a class="wordmark" href="/" aria-label="Crown Haven Apartment">CROWN HAVEN</a>
    <div class="nav-actions"><a href="/#request">Book</a><button type="button" id="menu-open" aria-haspopup="dialog">Menu</button></div>
  </header>
  <dialog id="site-menu" aria-label="Navigation">
    <button type="button" data-close>Close ×</button>
    <nav><a href="/">Home</a><a href="/#rooms">Our Rooms</a><a href="/#location">Location</a><a href="/#request">Book Your Stay</a></nav>
  </dialog>
  <main id="home">
    ${content}
  </main>
  <footer>
    <div class="footer-inner">
      <img class="footer-logo" src="/pictures/crown-haven-logo.png" alt="Crown Haven Apartment" width="656" height="598" loading="lazy">
      <div class="footer-contact"><address>39 Durosimi Street, Shomolu, Lagos</address><a href="tel:+2349061502639">Call 09061502639</a><a href="/#request">Request a stay</a></div>
    </div>
  </footer>
</body>
</html>`
}

export function submissionForm(rooms: Room[], key: string, input: Partial<ReturnType<typeof getBookingInput>["input"]> = {}, errors: string[] = []) {
  const roomField = rooms.length ? `
    <label class="wide">Room
      <select name="room" required>
        <option value="">Select a room</option>
        ${rooms.map(room => `<option value="${html(room.id)}" ${input.room === room.id ? 'selected' : ''}>${html(room.name)} · Up to ${html(room.capacity)} guests</option>`).join('')}
      </select>
    </label>` : '<p class="wide note">Tell us your dates and party size. We’ll confirm which rooms can accommodate you on the call.</p>'
  return `
    <section class="booking" id="request" aria-labelledby="booking-heading">
      <h2 id="booking-heading">Request a stay</h2>
      ${errors.length ? `<div class="errors" role="alert" tabindex="-1" autofocus><p>Check your request</p><ul>${errors.map(error => `<li>${html(error)}</li>`).join('')}</ul></div>` : ''}
      <form action="/requests" method="post">
        <input type="hidden" name="key" value="${html(key)}">
        ${roomField}
        <label>Check-in<input name="arrival" type="date" min="${lagosDate.format(new Date())}" value="${html(input.arrival)}" required></label>
        <label>Check-out<input name="departure" type="date" value="${html(input.departure)}" required></label>
        <label class="wide">Guests<input name="guests" type="number" min="1" step="1" value="${html(input.guests ?? 1)}" required></label>
        <p class="estimate wide" id="estimate" aria-live="polite">Room subtotal is based on ₦50,000 per night. The refundable caution fee is quoted separately.</p>
        <label>First name<input name="name" autocomplete="given-name" maxlength="80" value="${html(input.name)}" required></label>
        <label>WhatsApp number<input name="phone" type="tel" autocomplete="tel" placeholder="080… or +234…" value="${html(input.phone)}" maxlength="32" required></label>
        <label class="consent wide"><input type="checkbox" name="contact" value="yes" ${input.contact ? 'checked' : ''} required> I agree to receive a WhatsApp acknowledgement and a call from Crown Haven about this request.</label>
        <button class="wide" type="submit">Request a stay</button>
      </form>
    </section>`
}

const statusLabels: Record<string, string> = {
  queued: 'Queued', sending: 'Sending', accepted: 'Accepted by WhatsApp',
  failed: 'Failed', review: 'Needs review',
}

export function renderStaff(bookings: StaffRow[], enabled: boolean) {
  return page(`
    <section class="staff" aria-labelledby="staff-heading">
      <h2 id="staff-heading">Reservations inbox</h2>
      ${enabled ? '' : '<p>WhatsApp sending is disabled. Requests and their notifications remain in the queue.</p>'}
      ${bookings.length ? bookings.map(booking => `
      <article>
        <h3>${html(booking.reference)} · Pending availability</h3>
        <p>${html(booking.name)} · <a href="tel:${html(booking.phone)}">${html(booking.phone)}</a></p>
        <p>${html(booking.arrival)} to ${html(booking.departure)} · ${html(booking.guests)} guest(s) · ${money(booking.subtotal_kobo)} room subtotal</p>
        <p>Room <strong>${html(booking.room || 'To be assigned')}</strong></p>
        <p>Staff WhatsApp · ${statusLabels[booking.staff_status]}<br>Guest WhatsApp · ${statusLabels[booking.guest_status]}</p>
      </article>`).join('') : '<p>No saved requests.</p>'}
    </section>`)
}

export function roomShowcase(rooms: Room[]) {
  const published = rooms.filter(room => room.media?.some(media => media.published && media.type === 'image'))
  return `<section id="rooms" class="showcase"><div class="section-intro"><h2>${published.length ? 'Explore Our Rooms' : 'Explore the space'}</h2><p>${published.length ? 'Discover the spaces designed for your comfort.' : 'Look through the bedroom and kitchen before requesting your stay.'}</p></div>
    ${published.length ? `<div class="room-grid">${published.map(room => {
      const media = room.media!.filter(item => item.published)
      const cover = media.find(item => item.type === 'image')!
      return `<article><a class="room-cover" data-gallery="${html(room.id)}" href="/rooms/${html(room.slug || room.id)}"><img src="${html(cover.url)}" alt="${html(cover.alt)}" loading="lazy" decoding="async"></a>
        <div class="room-caption"><h3>${html(room.name)}</h3><p>₦50,000 per night</p><a data-gallery="${html(room.id)}" href="/rooms/${html(room.slug || room.id)}">View Room</a></div>
        <template data-room="${html(room.id)}" data-name="${html(room.name)}" data-slug="${html(room.slug || room.id)}">
          <h2>${html(room.name)}</h2><p>₦50,000 per night · Up to ${html(room.capacity)} guests</p>
          <details><summary>Room details</summary><p>${html(room.description)}</p><ul>${(room.amenities || []).map(item => `<li>${html(item)}</li>`).join('')}</ul></details>
          <div class="slides">${media.map(item => item.type === 'image' ? `<figure><img data-src="${html(item.url)}" alt="${html(item.alt)}"><figcaption>${html(item.caption)}</figcaption></figure>` : `<figure><video controls playsinline preload="none" data-src="${html(item.url)}" ${item.poster ? `poster="${html(item.poster)}"` : ''}>${item.captions ? `<track kind="captions" src="${html(item.captions)}" srclang="en" label="English" default>` : ''}</video><figcaption>${html(item.caption)}</figcaption></figure>`).join('')}</div>
        </template>
      </article>`
    }).join('')}</div>` : `<div class="room-photo-grid">
      ${[
        ['DSC_3653.jpg', 'Bedroom with floral bedding, artwork and an armchair', 'The bedroom'],
        ['DSC_3681.jpg', 'Bedroom with floral bedding and a marble-pattern wardrobe', 'Room details'],
        ['DSC_3669.jpg', 'Kitchen with a hob, sink and marble-pattern cabinets', 'The kitchen'],
      ].map(([file, alt, title]) => `<button class="room-photo" type="button" data-photo="/pictures/${file}" data-alt="${alt}" aria-label="View ${alt}"><img src="/pictures/${file}" alt="${alt}" loading="lazy" decoding="async"><span class="room-photo-content"><span class="room-photo-title">${title}</span><span class="room-photo-action">View photograph</span></span></button>`).join('')}
    </div><dialog id="photo-viewer" aria-label="Property photographs"><button id="photo-close" type="button">Close ×</button><img id="photo-full" alt=""><div class="photo-controls"><button id="photo-prev" type="button">Previous</button><output id="photo-count" aria-live="polite"></output><button id="photo-next" type="button">Next</button></div></dialog>`}
  </section>
  <dialog id="room-gallery" aria-label="Room gallery"><button data-close>Close ×</button><div id="gallery-content"></div>
    <div class="gallery-controls"><button id="previous-slide">Previous</button><output id="slide-count" aria-live="polite"></output><button id="next-slide">Next</button><button id="zoom-slide">Zoom</button><button id="share-room">Share room</button><button id="book-room">Book This Room</button></div><p id="gallery-message" role="status"></p>
    <details id="engagement-panel"><summary>Visitor comments and reactions</summary>
      <div id="reaction-controls"><button data-reaction="Like">Like</button><button data-reaction="Love">Love</button><button data-reaction="Wow">Wow</button><button data-reaction="">Remove reaction</button></div>
      <p id="reaction-totals"></p><div id="visitor-comments"></div>
      <form id="visitor-comment-form"><label>Display name<input name="displayName" maxlength="60" required></label><label>Comment<textarea name="comment" maxlength="500" required></textarea></label><button>Submit for approval</button></form>
    </details>
  </dialog>`
}

export function locationSection() {
  return `<section class="section-intro" id="location"><h2>Find us in Shomolu</h2><p>39 Durosimi Street, Shomolu, Lagos</p><a href="https://www.google.com/maps/search/?api=1&amp;query=39%20Durosimi%20Street%20Shomolu%20Lagos" target="_blank" rel="noopener">Search address on Google Maps ↗</a></section>`
}

export function propertyServices() {
  const cards = [
    ['DSC_3653.jpg', 'Bedroom with floral bedding, artwork and an armchair', 'The bedroom', 'View the bedroom'],
    ['DSC_3681.jpg', 'Bedroom with floral bedding and a marble-pattern wardrobe', 'Room details', 'Explore the room'],
    ['DSC_3669.jpg', 'Kitchen with a hob, sink and marble-pattern cabinets', 'The kitchen', 'View the kitchen'],
  ]
  return `<section id="services" class="services-section" aria-labelledby="services-heading">
    <div class="section-intro"><h2 id="services-heading">Crown Haven spaces</h2><p>Take a closer look at the spaces prepared for your stay.</p></div>
    <div class="services-grid">${cards.map(([file, alt, title, action]) => `<button class="service-card" type="button" data-photo="/pictures/${file}" data-alt="${alt}" aria-label="${action}"><img src="/pictures/${file}" alt="${alt}" loading="lazy" decoding="async"><span class="service-card-title">${title}</span><span class="service-card-action">${action}</span></button>`).join('')}</div>
  </section>`
}

export function tourSection() {
  return `<div class="section-intro apartment-intro"><h2>EXPLORE OUR APARTMENT</h2></div>
  <section id="tour" class="tour" aria-labelledby="tour-heading">
    <img class="tour-poster" src="/pictures/DSC_3653.jpg" alt="" loading="lazy">
    <div class="tour-content"><p>TAKE A TOUR</p><h2 id="tour-heading">Take a look inside</h2>
      <button id="tour-open" type="button" aria-haspopup="dialog" aria-controls="tour-viewer"><span aria-hidden="true">▶</span> Play apartment tour</button></div>
  </section>
  <dialog id="tour-viewer" aria-label="Apartment tour">
    <button id="tour-close" type="button" aria-label="Close tour and return to page">×</button>
    <div class="tour-choices"><button type="button" data-tour="/pictures/apartment-tour.mp4" data-poster="/pictures/DSC_3653.jpg">Apartment tour</button><button type="button" data-tour="/pictures/tour.m4v" data-poster="/pictures/DSC_3681.jpg">Room 2</button></div>
    <video id="tour-video" controls playsinline preload="none" poster="/pictures/DSC_3653.jpg"></video>
  </dialog>`
}
