# Crown Haven Apartment

Node.js 24, TypeScript, Vite and SQLite booking site. Vercel hosts the public front end; a Render web service saves requests and displays the WhatsApp send step. No payment verification is included.

## Booking flow

1. The Vercel form submits guest details to Render. Render saves a booking ID in SQLite.
2. The guest must tap **Send booking to Crown Haven on WhatsApp**, then press **Send** in WhatsApp. Opening the chat alone does not deliver the request.
3. The message goes to **09061502639** (`2349061502639` internationally). Crown Haven calls to confirm availability. The stay is pending until that call.
4. Optional Meta Cloud API settings also send staff and guest template notifications. These are separate from the guest's manual WhatsApp step.

The manual WhatsApp flow needs no Meta token or template. The guest needs WhatsApp and the apartment number must be active on WhatsApp.

## Render setup

1. Create a **Web Service** from this GitHub repository. Select **Node**. Set build command to `npm ci` and start command to `npm start`. The `prestart` script builds the TypeScript/Vite assets. Use Node 24 or newer, as required by `package.json`.
2. Add a **persistent disk** mounted at `/var/data`. Set `BOOKING_DB=/var/data/bookings.sqlite`. Keep this SQLite service at one instance. Without the disk, bookings and queued notifications can be lost on restart or redeploy.
3. Add each value from [`.env.render.example`](.env.render.example) in Render **Environment**. Render supplies `PORT`; do not set it. `HOST=0.0.0.0` allows Render to reach the service.
4. Set `PUBLIC_SITE_ORIGIN` to the exact Vercel origin, including `https://` and without a trailing slash. The current URL is `https://crownhaven-virid.vercel.app`. Cross-site form posts from other origins stay blocked.
5. Set a unique `STAFF_USERNAME` and long `STAFF_PASSWORD` for `/staff`. Keep these private. The SQLite database contains guest contact details, so restrict staff access and keep protected backups.
6. Deploy and open the Render service URL. Keep that URL for the Vercel setting below.

## Connect Vercel

In Vercel **Project Settings → Environment Variables**, add `VITE_BOOKING_API_URL` with the Render base URL, for example `https://crown-haven-booking.onrender.com`. This URL is public, not a secret. Select Production (and Preview if needed), then **redeploy** Vercel because Vite embeds the URL at build time. Never put the Meta token in a `VITE_` variable.

Without `VITE_BOOKING_API_URL`, the Vercel form is disabled and shows a contact message. The static Vercel page cannot save a booking by itself. Render must also be deployed before testing the full flow.

## Optional automatic WhatsApp notifications via Meta

The guest's manual send step is enough to deliver the request. For automatic server notifications to staff and the guest:

1. In Meta for Developers / WhatsApp Manager, create or connect the business portfolio, app, WhatsApp Business Account and an approved sending phone number. Copy its numeric **Phone Number ID**, which differs from the visible number.
2. Create a system user with access to the WhatsApp business assets and a long-lived token with WhatsApp messaging permission. Put that token only in Render's secret `WHATSAPP_ACCESS_TOKEN` environment variable. Do not use a temporary test token for lasting deployment.
3. Create and get approval for two templates in the same language. Their **body** variables must appear in exactly this order:
   - Staff: `New Crown Haven request {{1}}. Check-in {{2}}, check-out {{3}}, guests {{4}}. Open the reservations inbox for the guest's callback number.`
   - Guest: `Thanks for your Crown Haven request. Your booking ID is {{1}}. Our team will call you to confirm availability.`
4. Set `WHATSAPP_GRAPH_VERSION`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_STAFF_TEMPLATE`, `WHATSAPP_GUEST_TEMPLATE`, and the matching `WHATSAPP_TEMPLATE_LANGUAGE` in Render. Keep `WHATSAPP_STAFF_NUMBER=2349061502639`, with digits only and no leading Nigerian `0`.
5. The sender and staff destination must be able to message each other. If **09061502639** is also the Cloud API sender, verify whether it can receive its own outbound staff notification; use a separate staff WhatsApp number if needed. Complete any production messaging requirements shown in the Meta dashboard.
6. Redeploy Render. Send a test booking with your own opted-in guest number, then press **Send** in WhatsApp. Verify the manual message on the apartment phone, the optional guest template on the guest phone, and `/staff` for the booking ID and notification states. Meta test senders may require recipients in a test allowlist.

The worker starts only when the Graph version, Phone Number ID, token, staff number, and **both** template names are set. Otherwise jobs remain queued. `Accepted by WhatsApp` means Meta accepted the API request; it does not prove handset delivery. There is currently no delivery-status webhook.

## Local development

Run `npm install`, copy `.env.example` to `.env`, then run `npm run dev`. Use `BOOKING_DB=./data/bookings.sqlite` locally. Run `npm test` for the booking and queue checks. Do not commit `.env`, Render secrets or the database.

Room records in `rooms.json` may define `id`, `slug`, `name`, `capacity`, `description`, `amenities`, `published` and ordered media. The currently empty inventory allows a general stay request.
