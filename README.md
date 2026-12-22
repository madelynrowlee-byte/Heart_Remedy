# Heart Remedy

A warm, installable Emotion Code practice app for Madelyn Rowley. Clients can book from the website or install the same experience as a phone app. Madelyn manages availability, services, clients, session receipts, balances, and messages from a private practitioner view.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Sign in

- Practitioner passcode: `2468` (change this in Settings)
- Demo clients:
  - Elena Vasquez · `elena@example.com` · `1842`
  - Jordan Hale · `jordan@example.com` · `3901`
  - Priya Shah · `priya@example.com` · `5520`

## What is included

- Client and practitioner views with matching mobile and desktop layouts
- Progressive Web App install support
- Weekly availability, date overrides, and the 9:00 PM next-day booking cutoff
- Individual sessions, package deals, phone and in-person booking
- Session receipts with trapped emotions and synced notes
- Balances, payment options, in-app messages, vCard download, and calendar invites with reminders
- Persistent SQLite storage in `data/heart-remedy.db`
