import './site.css'

const navigationEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
if (navigationEntry?.type === 'reload' && document.querySelector('.hero')) {
  history.scrollRestoration = 'manual'
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search)
  window.addEventListener('pageshow', () => window.scrollTo(0, 0), { once: true })
}

const form = document.querySelector<HTMLFormElement>('.booking form')
if (form?.id === 'booking-form') {
  const backend = import.meta.env.VITE_BOOKING_API_URL?.trim().replace(/\/+$/, '')
  const note = document.querySelector<HTMLElement>('#booking-note')
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')
  if (backend && /^https:\/\/[^/?#]+$/.test(backend)) {
    form.action = backend + '/requests'
    form.querySelector<HTMLInputElement>('[name="key"]')!.value = crypto.randomUUID()
    if (submit) { submit.disabled = false; submit.textContent = 'Continue to WhatsApp' }
  } else {
    if (note) note.textContent = 'Online booking is being connected. Please contact Crown Haven on 09061502639 for now.'
    if (submit) { submit.disabled = true; submit.textContent = 'Online booking coming soon' }
  }
}

const arrival = form?.querySelector<HTMLInputElement>('[name="arrival"]')
const departure = form?.querySelector<HTMLInputElement>('[name="departure"]')
if (arrival && departure) {
  const estimate = document.querySelector<HTMLElement>('#estimate')
  const formatMoney = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 0 })
  const updateEstimate = () => {
    const nights = (departure.valueAsNumber - arrival.valueAsNumber) / 86_400_000
    const nextDate = new Date(arrival.valueAsNumber + 86_400_000)
    departure.min = arrival.value ? nextDate.toISOString().slice(0, 10) : arrival.min
    if (!estimate) return
    estimate.textContent = nights > 0
      ? nights + (nights === 1 ? ' night' : ' nights') + ' × ₦50,000 = ₦' +
        formatMoney.format(nights * 50_000) + '. Refundable caution fee quoted separately.'
      : 'Room subtotal is based on ₦50,000 per night. The refundable caution fee is quoted separately.'
  }
  arrival.addEventListener('change', updateEstimate)
  departure.addEventListener('change', updateEstimate)
  updateEstimate()
}

const navigation = document.querySelector('.navigation')
if (navigation && document.querySelector('.hero')) {
  const updateNavigation = () => navigation.classList.toggle('scrolled', window.scrollY > 0)
  updateNavigation()
  window.addEventListener('scroll', updateNavigation, { passive: true })
}

const menu = document.querySelector<HTMLDialogElement>('#site-menu')!
document.querySelector('#menu-open')?.addEventListener('click', () => menu.showModal())
menu.querySelector('[data-close]')?.addEventListener('click', () => menu.close())
menu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => menu.close()))

const gallery = document.querySelector<HTMLDialogElement>('#room-gallery')
if (gallery) {
  const content = gallery.querySelector<HTMLElement>('#gallery-content')!
  const message = gallery.querySelector<HTMLElement>('#gallery-message')!
  let slides: HTMLElement[] = []
  let index = 0
  let selectedRoom = ''
  let shareUrl = ''
  let origin: HTMLElement | null = null
  let ownsHistory = false
  async function refreshEngagement() {
    const target = selectedRoom
    try {
      const response = await fetch('/engagement?target=' + encodeURIComponent(target))
      if (!response.ok) throw Error()
      const data = await response.json() as {reactions: {reaction:string;total:number}[];comments:{id:string;name:string;body:string}[]}
      if (selectedRoom !== target) return
      gallery!.querySelector('#reaction-totals')!.textContent = data.reactions.map(item => item.reaction + ' ' + item.total).join(' · ')
      const list = gallery!.querySelector('#visitor-comments')!
      list.replaceChildren()
      for (const comment of data.comments) {
        const entry = document.createElement('p')
        entry.textContent = comment.name + ' — ' + comment.body
        const report = document.createElement('button')
        report.textContent = 'Report'
        report.onclick = () => { void engagementAction('report', {id:comment.id}) }
        entry.append(report)
        list.append(entry)
      }
    } catch { message.textContent = 'Comments are temporarily unavailable.' }
  }
  async function engagementAction(action: string, data: Record<string,string>) {
    try {
      const response = await fetch('/engagement/' + action + '?target=' + encodeURIComponent(selectedRoom), {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(data),
      })
      const result = await response.json()
      message.textContent = result.error || result.message || 'Saved.'
      if (response.ok) await refreshEngagement()
    } catch { message.textContent = 'Could not save. Please try again.' }
  }
  gallery.querySelectorAll<HTMLElement>('[data-reaction]').forEach(button => button.addEventListener('click', () => {
    void engagementAction('reaction', {reaction:button.dataset.reaction!})
  }))
  gallery.querySelector<HTMLFormElement>('#visitor-comment-form')!.addEventListener('submit', event => {
    event.preventDefault()
    const fields = new FormData(event.currentTarget as HTMLFormElement)
    void engagementAction('comment', {name:String(fields.get('displayName')),comment:String(fields.get('comment'))})
  })
  function stopVideos() {
    content.querySelectorAll('video').forEach(video => video.pause())
  }
  function showSlide(next: number) {
    stopVideos()
    index = (next + slides.length) % slides.length
    slides.forEach((slide, position) => {
      slide.hidden = position !== index
      slide.classList.remove('zoomed')
    })
    const media = slides[index]?.querySelector<HTMLImageElement | HTMLVideoElement>('[data-src]')
    if (media && !media.getAttribute('src')) {
      media.src = media.dataset.src!
      media.addEventListener('error', () => { message.textContent = 'This media is unavailable. Please try the next slide.' }, { once: true })
    }
    gallery!.querySelector('#slide-count')!.textContent = `${index + 1} / ${slides.length}`
    message.textContent = ''
  }
  function closeGallery() {
    if (ownsHistory) history.back()
    else gallery!.close()
  }
  document.querySelectorAll<HTMLElement>('[data-gallery]').forEach(link => link.addEventListener('click', event => {
    const template = Array.from(document.querySelectorAll<HTMLTemplateElement>('template[data-room]')).find(item => item.dataset.room === link.dataset.gallery)
    if (!template) return
    event.preventDefault()
    origin = link
    selectedRoom = template.dataset.room!
    shareUrl = new URL('/rooms/' + template.dataset.slug, location.origin).href
    content.replaceChildren(template.content.cloneNode(true))
    slides = Array.from(content.querySelectorAll('figure'))
    if (!slides.length) return
    gallery.showModal()
    history.pushState({ gallery: true }, '')
    ownsHistory = true
    showSlide(0)
    void refreshEngagement()
  }))
  window.addEventListener('popstate', () => { if (gallery.open) { ownsHistory = false; gallery.close() } })
  gallery.addEventListener('cancel', event => { event.preventDefault(); closeGallery() })
  gallery.addEventListener('close', () => { stopVideos(); origin?.focus() })
  gallery.querySelector('[data-close]')!.addEventListener('click', closeGallery)
  gallery.querySelector('#previous-slide')!.addEventListener('click', () => showSlide(index - 1))
  gallery.querySelector('#next-slide')!.addEventListener('click', () => showSlide(index + 1))
  gallery.querySelector('#zoom-slide')!.addEventListener('click', () => slides[index].classList.toggle('zoomed'))
  gallery.addEventListener('keydown', event => {
    if ((event.target as HTMLElement).closest('input,textarea,video')) return
    if (event.key === 'ArrowLeft') showSlide(index - 1)
    if (event.key === 'ArrowRight') showSlide(index + 1)
  })
  let touchStart = 0
  content.addEventListener('touchstart', event => { touchStart = event.changedTouches[0].clientX }, { passive: true })
  content.addEventListener('touchend', event => {
    const distance = event.changedTouches[0].clientX - touchStart
    if (Math.abs(distance) > 60) showSlide(index + (distance < 0 ? 1 : -1))
  }, { passive: true })
  gallery.querySelector('#share-room')!.addEventListener('click', async () => {
    try {
      if (navigator.share) await navigator.share({ url: shareUrl })
      else { await navigator.clipboard.writeText(shareUrl); message.textContent = 'Room link copied.' }
    } catch { message.textContent = 'Sharing cancelled or unavailable.' }
  })
  gallery.querySelector('#book-room')!.addEventListener('click', () => {
    const selector = document.querySelector<HTMLSelectElement>('select[name="room"]')
    if (selector) selector.value = selectedRoom
    gallery.addEventListener('close', () => {
      document.querySelector('#request')?.scrollIntoView()
      document.querySelector<HTMLInputElement>('[name="arrival"]')?.focus({ preventScroll: true })
    }, { once: true })
    closeGallery()
  })
}

const tourViewer = document.querySelector<HTMLDialogElement>('#tour-viewer')
if (tourViewer) {
  const video = tourViewer.querySelector<HTMLVideoElement>('#tour-video')!
  const openButton = document.querySelector<HTMLButtonElement>('#tour-open')!
  const choices = Array.from(tourViewer.querySelectorAll<HTMLButtonElement>('[data-tour]'))
  function selectVideo(button: HTMLButtonElement) {
    video.pause()
    video.poster = button.dataset.poster!
    video.src = button.dataset.tour!
    choices.forEach(choice => choice.setAttribute('aria-pressed', String(choice === button)))
    void video.play().catch(() => {})
  }
  openButton.addEventListener('click', event => {
    if (typeof tourViewer.showModal !== 'function') return
    event.preventDefault()
    tourViewer.showModal()
    selectVideo(choices[0])
  })
  choices.forEach(button => button.addEventListener('click', () => selectVideo(button)))
  function closeTour() { tourViewer!.close() }
  tourViewer.querySelector('#tour-close')!.addEventListener('click', closeTour)
  tourViewer.addEventListener('close', () => {
    video.pause()
    video.removeAttribute('src')
    video.load()
    openButton.focus({ preventScroll: true })
  })
}

const photoViewer = document.querySelector<HTMLDialogElement>('#photo-viewer')
if (photoViewer) {
  const photos = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-photo]'))
  const full = photoViewer.querySelector<HTMLImageElement>('#photo-full')!
  const count = photoViewer.querySelector<HTMLOutputElement>('#photo-count')!
  let index = 0
  let opener: HTMLButtonElement | null = null
  let addedHistory = false
  function show(next: number) {
    index = (next + photos.length) % photos.length
    full.src = photos[index].dataset.photo!
    full.alt = photos[index].dataset.alt!
    count.textContent = `${index + 1} / ${photos.length}`
  }
  photos.forEach((photo, position) => photo.addEventListener('click', () => {
    opener = photo
    show(position)
    photoViewer.showModal()
    history.pushState({ photos: true }, '')
    addedHistory = true
  }))
  function close() { if (addedHistory) history.back(); else photoViewer!.close() }
  window.addEventListener('popstate', () => {
    if (photoViewer.open) { addedHistory = false; photoViewer.close() }
  })
  photoViewer.addEventListener('cancel', event => { event.preventDefault(); close() })
  photoViewer.addEventListener('close', () => opener?.focus())
  photoViewer.querySelector('#photo-close')!.addEventListener('click', close)
  photoViewer.querySelector('#photo-prev')!.addEventListener('click', () => show(index - 1))
  photoViewer.querySelector('#photo-next')!.addEventListener('click', () => show(index + 1))
  photoViewer.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') show(index - 1)
    if (event.key === 'ArrowRight') show(index + 1)
  })
  let start = 0
  full.addEventListener('touchstart', event => { start = event.changedTouches[0].clientX }, { passive: true })
  full.addEventListener('touchend', event => {
    const distance = event.changedTouches[0].clientX - start
    if (Math.abs(distance) > 60) show(index + (distance < 0 ? 1 : -1))
  }, { passive: true })
}
