# Heart Remedy

A warm, installable Emotion Code practice app for Madelyn Rowley. Clients can book from the website or install the same experience as a phone app. Madelyn manages availability, services, clients, session receipts, balances, and messages from a private practitioner view.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Without `DATABASE_URL`, local development uses SQLite in `data/heart-remedy.db`.

## Durable storage

On Vercel, set `DATABASE_URL` or `POSTGRES_URL` to a hosted Postgres database such as Neon. Heart Remedy creates its tables, seeds the practice, and stores uploaded seal and profile photos in that database.

If those variables are missing, the live site keeps running on temporary storage so it stays available, but bookings and settings can reset after a redeploy or cold start.

## Sign in

The practitioner view asks for a passcode and requires a new passcode on first use. Clients set up booking with a full name and phone number. Returning client sign-in still uses the phone or email on the client record plus the access code. Demo codes are not shown on the public site.

## Booking notifications

Set `NOTIFY_WEBHOOK_URL` and `NOTIFY_WEBHOOK_SIGNING_SECRET` to POST `client.account_created`, `booking.slot_saved`, and `booking.payment_submitted` events. Deliveries are signed with `X-Heart-Remedy-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<rawBody>")>`. If either variable is missing, the webhook is skipped. Confirmation texts are sent from Madelyn's phone with a prefilled `sms:` link after she confirms a booking.

## What is included

- Client and practitioner views with matching mobile and desktop layouts
- Progressive Web App install support
- Weekly availability, date overrides, and the 9:00 PM next-day booking cutoff
- Individual sessions, package deals, phone and in-person booking
- Session receipts with trapped emotions and synced notes
- Balances, payment options, in-app messages, vCard download, and calendar invites with reminders
- Docket appointments API at `/api/docket/appointments`
- Hosted Postgres persistence, with SQLite kept as a local fallback
