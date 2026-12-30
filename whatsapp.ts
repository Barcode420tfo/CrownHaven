import type { DatabaseSync } from 'node:sqlite'
import type { BookingRow, NotificationJob } from './types.ts'

const retryDelays = [60_000, 300_000, 1_800_000]

export function createWhatsAppWorker(database: DatabaseSync, env: NodeJS.ProcessEnv, fetchMessage = fetch) {
  const sender = env.WHATSAPP_PHONE_NUMBER_ID
  const token = env.WHATSAPP_ACCESS_TOKEN
  const version = env.WHATSAPP_GRAPH_VERSION
  const staffRecipient = env.WHATSAPP_STAFF_NUMBER || '2349061502639'
  const staffTemplate = env.WHATSAPP_STAFF_TEMPLATE
  const guestTemplate = env.WHATSAPP_GUEST_TEMPLATE
  const enabled = Boolean(/^v\d+\.\d+$/.test(version || '') && /^\d+$/.test(sender || '') &&
    /^\d{8,15}$/.test(staffRecipient) && token && staffTemplate && guestTemplate)
  const claim = database.prepare(`
    UPDATE notifications
    SET status = 'sending', attempts = attempts + 1, next_attempt = ?
    WHERE (booking_reference, audience) = (
      SELECT booking_reference, audience FROM notifications
      WHERE status = 'queued' AND next_attempt <= ?
      ORDER BY next_attempt, rowid LIMIT 1
    )
    RETURNING *
  `)
  const findBooking = database.prepare('SELECT * FROM bookings WHERE reference = ?')
  const update = database.prepare(`
    UPDATE notifications SET status = ?, provider_id = ?, error_code = ?, next_attempt = ?
    WHERE booking_reference = ? AND audience = ?
  `)
  const recover = database.prepare(`
    UPDATE notifications SET status = 'review', error_code = 'interrupted'
    WHERE status = 'sending' AND next_attempt < ?
  `)
  let running = false

  async function deliver(job: NotificationJob) {
    const booking = findBooking.get(job.booking_reference) as unknown as BookingRow
    const isStaff = job.audience === 'staff'
    const args = isStaff
      ? [booking.reference, booking.arrival, booking.departure, String(booking.guests)]
      : [booking.reference]
    const finish = (status: string, providerId: string | null = null, code: string | null = null, nextAttempt = 0) => {
      update.run(status, providerId, code, nextAttempt, job.booking_reference, job.audience)
    }
    try {
      const response = await fetchMessage('https://graph.facebook.com/' + version + '/' + sender + '/messages', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10_000),
        redirect: 'error',
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: isStaff ? staffRecipient : booking.phone.slice(1),
          type: 'template',
          template: {
            name: isStaff ? staffTemplate : guestTemplate,
            language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE || 'en' },
            components: [{ type: 'body', parameters: args.map(text => ({ type: 'text', text })) }],
          },
        }),
      })
      if (response.status === 429 && job.attempts <= retryDelays.length) {
        finish('queued', null, '429', Date.now() + retryDelays[job.attempts - 1])
        return
      }
      if (!response.ok) {
        finish(response.status >= 500 ? 'review' : 'failed', null, String(response.status))
        return
      }
      const result = await response.json()
      const id = result.messages?.[0]?.id
      if (typeof id === 'string' && id) finish('accepted', id)
      else finish('review', null, 'missing_receipt')
    } catch {
      finish('review', null, 'uncertain_delivery')
    }
  }

  return {
    enabled,
    async run() {
      if (!enabled || running) return
      running = true
      try {
        recover.run(Date.now())
        for (let count = 0; count < 20; count++) {
          const now = Date.now()
          const job = claim.get(now + 30_000, now) as unknown as NotificationJob | undefined
          if (!job) break
          await deliver(job)
        }
      } catch (error) {
        console.error('WhatsApp queue error:', error instanceof Error ? error.name : "unknown")
      } finally {
        running = false
      }
    },
  }
}
