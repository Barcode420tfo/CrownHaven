# Crown Haven Apartment

Phase-one booking request app built with Node.js 24, TypeScript, Vite, server-rendered HTML, CSS and SQLite. The public form accepts date enquiries and shows the room subtotal. It saves the request and both WhatsApp notification jobs together. Staff can look up the booking ID, get the guest's callback number and review the notification states.

## Local preview

Run `npm install` once, then `npm run dev` for a watching development server. Vite rebuilds the browser assets on edits. Refresh the page to see changes. Run `npm start` for a type-checked production build and server and open http://127.0.0.1:3000. Run `npm test` for the synthetic booking and WhatsApp queue check. The preview starts with an empty room inventory and accepts date enquiries for staff to handle. After the owner approves rooms, add entries with `id`, `name` and `capacity` to `rooms.json`.

Copy `.env.example` to `.env` to configure local credentials. Set `STAFF_USERNAME` and `STAFF_PASSWORD` to enable the local inbox at `/staff`. SQLite stores guest contact details, so keep the database on private storage. The local staff sign-in and database configuration require production access controls and protected storage before public deployment.

## WhatsApp setup

Set the Graph API version, WhatsApp Business sender phone-number ID, access token, staff destination and approved template names in `.env`. Use an authorised sender that can send to the staff destination. The current test destination is +234 703 614 0367.

Use positional body parameters in both templates.

- Staff template with four parameters for booking ID, check-in, check-out and guest count. Suggested text follows. “New Crown Haven request {{1}}. Check-in {{2}}, check-out {{3}}, guests {{4}}. Open the reservations inbox for the guest’s callback number.”
- Guest template with one booking ID parameter. “Thanks for your Crown Haven request. Your booking ID is {{1}}. Our team will call you to confirm availability.”

While WhatsApp is unconfigured, requests are saved and both notifications stay queued. A successful API response records provider acceptance. Confirm actual delivery using authorised test recipients before launch. The worker retries rate limits. For an ambiguous send outcome, staff can check the conversation with the booking ID before sending a duplicate. Use only synthetic guest numbers in local testing and a fresh database for production.

## Room galleries

Place approved media in pictures. Room records in rooms.json accept id, slug, name, capacity, description, amenities, published, and an ordered media array. Media entries accept id, type (image or video), url (/pictures/filename.avif), alt, caption, poster, captions (VTT), and published. The first published image is the cover. Restart after inventory changes. A hero.avif, hero.webp or hero.jpg overrides the kitchen fallback.

Two additive SQLite tables, visitor_comments and visitor_reactions, are created automatically. Staff-authenticated GET /engagement/moderation lists comments. POST to that endpoint with JSON id and status (approved, rejected, hidden, pending) moderates them.

Pending phase-two work includes the media upload/editor UI, moderation UI, apartment tour, analytics consent integration, room Open Graph tags, thumbnails, booking overlay, and browser/device verification. Approved room inventory and media are required to populate the galleries.
