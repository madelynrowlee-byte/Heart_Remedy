import type Database from "better-sqlite3";
import { hashPin, DEFAULT_PIN } from "./auth";
import { addDays, localDate, zonedLocalToUtc } from "./time";

const TIMEZONE = "America/Denver";

const paymentOptions = [
  {
    id: "venmo",
    label: "Venmo",
    handle: "@MadelynRowley",
    url: "https://venmo.com/",
    instructions: "Send payment to @MadelynRowley and add your name in the note.",
  },
  {
    id: "zelle",
    label: "Zelle",
    handle: "madelyn@heartremedy.example",
    url: "",
    instructions: "Send with Zelle to madelyn@heartremedy.example.",
  },
  {
    id: "cashapp",
    label: "Cash App",
    handle: "$MadelynRowley",
    url: "https://cash.app/",
    instructions: "Send to $MadelynRowley in Cash App.",
  },
  {
    id: "paypal",
    label: "PayPal",
    handle: "paypal.me/MadelynRowley",
    url: "https://www.paypal.com/",
    instructions: "Pay with PayPal and include your name.",
  },
  {
    id: "card",
    label: "Card",
    handle: "Card payment link",
    url: "",
    instructions: "Ask Madelyn for a card link if you prefer to pay by card.",
  },
];

export function seedIfNeeded(db: Database.Database) {
  const existing = db.prepare("SELECT id FROM settings WHERE id = 1").get();
  if (existing) return;
  seedAll(db);
}

export function seedAll(db: Database.Database) {
  const now = new Date().toISOString();
  const today = localDate(TIMEZONE);
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM notifications").run();
    db.prepare("DELETE FROM messages").run();
    db.prepare("DELETE FROM ledger").run();
    db.prepare("DELETE FROM session_records").run();
    db.prepare("DELETE FROM bookings").run();
    db.prepare("DELETE FROM package_purchases").run();
    db.prepare("DELETE FROM clients").run();
    db.prepare("DELETE FROM availability_overrides").run();
    db.prepare("DELETE FROM weekly_availability").run();
    db.prepare("DELETE FROM services").run();
    db.prepare("DELETE FROM settings").run();

    db.prepare(
      `INSERT INTO settings (
        id, practitioner_name, business_name, tagline, description, phone, email, service_area,
        timezone, pin_hash, seal_path, photo_path, payment_options, sms_webhook_url, notify_browser, sample_data,
        cutoff_hour, cutoff_minute
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 1, 1, 21, 0)`,
    ).run(
      "Madelyn Rowley",
      "Heart Remedy",
      "Emotion Code healing",
      "Heart Remedy is a calm place to release trapped emotions and return to the ease your heart already knows. Through the Emotion Code, Madelyn helps you find and let go of emotions stored in the body, so you can feel clearer, softer, and more like yourself.",
      "(801) 555-0199",
      "madelyn@heartremedy.example",
      "Wasatch Front, Utah · phone sessions welcome anywhere",
      TIMEZONE,
      hashPin(DEFAULT_PIN),
      "/seal/official-seal.png",
      "/profile/madelyn-profile.jpg",
      JSON.stringify(paymentOptions),
    );

    const services = [
      [
        "svc-individual",
        "Individual Session",
        "A focused Emotion Code session to find and release trapped emotions. Choose over the phone or in person.",
        "individual",
        60,
        8500,
        1,
        null,
        1,
        1,
        1,
        1,
      ],
      [
        "svc-pack3",
        "3-Session Package",
        "Three individual sessions at a gentler package rate. A lovely way to continue the work as emotions surface.",
        "package",
        60,
        22500,
        3,
        25500,
        1,
        1,
        1,
        2,
      ],
      [
        "svc-pack5",
        "5-Session Package",
        "Five sessions with the deepest savings. Ideal if you would like steady support over several weeks.",
        "package",
        60,
        35000,
        5,
        42500,
        1,
        1,
        1,
        3,
      ],
    ];
    const insertService = db.prepare(
      `INSERT INTO services (
        id, name, description, kind, duration_minutes, price_cents, session_count, compare_at_cents,
        allow_phone, allow_in_person, enabled, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const service of services) insertService.run(...service);

    const windows = [
      [1, "10:00", "18:00"],
      [2, "10:00", "18:00"],
      [3, "10:00", "18:00"],
      [4, "10:00", "18:00"],
      [5, "10:00", "17:00"],
      [6, "10:00", "14:00"],
    ];
    const insertWindow = db.prepare(
      "INSERT INTO weekly_availability (id, weekday, start_time, end_time) VALUES (?, ?, ?, ?)",
    );
    windows.forEach((window, index) => {
      insertWindow.run(`win-${index + 1}`, window[0], window[1], window[2]);
    });

    const clients = [
      ["cli-elena", "Elena Vasquez", "elena@example.com", "(801) 555-0142", "1842", addDays(today, -62), "Prefers morning phone sessions.", 1],
      ["cli-jordan", "Jordan Hale", "jordan@example.com", "(801) 555-0198", "3901", addDays(today, -28), "Asked about in-person if travel works.", 1],
      ["cli-priya", "Priya Shah", "priya@example.com", "(801) 555-0177", "5520", addDays(today, -14), "On the 3-session package.", 1],
    ];
    const insertClient = db.prepare(
      `INSERT INTO clients (id, name, email, phone, access_code, start_date, notes, is_sample, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const client of clients) insertClient.run(...client, now);

    const past1 = addDays(today, -21);
    const past2 = addDays(today, -10);
    const past3 = addDays(today, -4);
    const upcoming = addDays(today, 3);
    const upcoming2 = addDays(today, 5);

    insertBooking(db, {
      id: "bkg-elena-1",
      clientId: "cli-elena",
      serviceId: "svc-individual",
      date: past1,
      time: "10:00",
      format: "phone",
      status: "completed",
    });
    insertBooking(db, {
      id: "bkg-elena-2",
      clientId: "cli-elena",
      serviceId: "svc-individual",
      date: past2,
      time: "11:00",
      format: "phone",
      status: "completed",
    });
    insertBooking(db, {
      id: "bkg-jordan-1",
      clientId: "cli-jordan",
      serviceId: "svc-individual",
      date: past3,
      time: "15:00",
      format: "in_person",
      status: "completed",
    });
    insertBooking(db, {
      id: "bkg-priya-1",
      clientId: "cli-priya",
      serviceId: "svc-pack3",
      packageId: "pkg-priya",
      date: past2,
      time: "14:00",
      format: "phone",
      status: "completed",
    });
    insertBooking(db, {
      id: "bkg-elena-up",
      clientId: "cli-elena",
      serviceId: "svc-individual",
      date: upcoming,
      time: "10:00",
      format: "phone",
      status: "scheduled",
    });
    insertBooking(db, {
      id: "bkg-priya-up",
      clientId: "cli-priya",
      serviceId: "svc-pack3",
      packageId: "pkg-priya",
      date: upcoming2,
      time: "13:00",
      format: "in_person",
      status: "scheduled",
    });

    db.prepare(
      `INSERT INTO package_purchases (id, client_id, service_id, sessions_total, sessions_used, price_cents, created_at)
       VALUES ('pkg-priya', 'cli-priya', 'svc-pack3', 3, 2, 22500, ?)`,
    ).run(now);

    insertSession(db, {
      id: "ses-elena-1",
      bookingId: "bkg-elena-1",
      clientId: "cli-elena",
      date: past1,
      time: "10:00",
      format: "phone",
      emotions: ["Heartache", "Grief", "Love Unreceived"],
      notes: "Elena felt a softening around an old goodbye. We released three trapped emotions and closed with grounding breath.",
    });
    insertSession(db, {
      id: "ses-elena-2",
      bookingId: "bkg-elena-2",
      clientId: "cli-elena",
      date: past2,
      time: "11:00",
      format: "phone",
      emotions: ["Overwhelm", "Unsupported"],
      notes: "Two emotions released. Elena noticed more space in her chest and a quieter mind afterward.",
    });
    insertSession(db, {
      id: "ses-jordan-1",
      bookingId: "bkg-jordan-1",
      clientId: "cli-jordan",
      date: past3,
      time: "15:00",
      format: "in_person",
      emotions: ["Anger", "Betrayal", "Conflict", "Worthless"],
      notes: "In-person session. Four trapped emotions released. Jordan asked to keep notes simple and practical.",
    });
    insertSession(db, {
      id: "ses-priya-1",
      bookingId: "bkg-priya-1",
      clientId: "cli-priya",
      date: past2,
      time: "14:00",
      format: "phone",
      emotions: ["Anxiety", "Fear", "Vulnerability"],
      notes: "First package session. Three emotions released. Priya felt lighter and more settled by the end.",
    });

    const ledger = db.prepare(
      `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    ledger.run("led-e1", "cli-elena", "charge", 8500, "Individual session", "", "bkg-elena-1", null, now);
    ledger.run("led-e2", "cli-elena", "charge", 8500, "Individual session", "", "bkg-elena-2", null, now);
    ledger.run("led-e3", "cli-elena", "charge", 8500, "Upcoming individual session", "", "bkg-elena-up", null, now);
    ledger.run("led-e4", "cli-elena", "payment", 25500, "Payment received", "Venmo", null, null, now);
    ledger.run("led-j1", "cli-jordan", "charge", 8500, "In-person individual session", "", "bkg-jordan-1", null, now);
    ledger.run("led-p1", "cli-priya", "charge", 22500, "3-Session Package", "", null, "pkg-priya", now);
    ledger.run("led-p2", "cli-priya", "payment", 15000, "Partial payment", "Zelle", null, null, now);

    const insertMessage = db.prepare(
      `INSERT INTO messages (id, client_id, sender, body, created_at, read_at) VALUES (?, ?, ?, ?, ?, ?)`,
    );
    insertMessage.run(
      "msg-1",
      "cli-elena",
      "client",
      "Hi Madelyn, thank you for last time. I slept so much better. Could we keep the next session on the phone?",
      new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
      new Date(Date.now() - 1000 * 60 * 60 * 25).toISOString(),
    );
    insertMessage.run(
      "msg-2",
      "cli-elena",
      "practitioner",
      "Of course, Elena. I have you on the phone for the upcoming session. Text me if anything shifts.",
      new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
      new Date(Date.now() - 1000 * 60 * 60 * 23).toISOString(),
    );
    insertMessage.run(
      "msg-3",
      "cli-jordan",
      "client",
      "Hi Madelyn, I have an Emotion Code question about a heaviness that came up after our session. Is that common?",
      new Date(Date.now() - 1000 * 60 * 40).toISOString(),
      null,
    );

    db.prepare(
      `INSERT INTO notifications (id, kind, title, body, client_id, created_at, read_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      "ntf-1",
      "message",
      "Jordan Hale sent a message",
      "Hi Madelyn, I have an Emotion Code question about a heaviness that came up after our session. Is that common?",
      "cli-jordan",
      new Date(Date.now() - 1000 * 60 * 40).toISOString(),
      null,
    );

    db.prepare(
      "INSERT INTO meta(key, value) VALUES('sync_revision', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run();
    db.prepare(
      "INSERT INTO meta(key, value) VALUES('seeded', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run();
  });
  tx();
}

function insertBooking(
  db: Database.Database,
  booking: {
    id: string;
    clientId: string;
    serviceId: string;
    packageId?: string;
    date: string;
    time: string;
    format: string;
    status: string;
  },
) {
  const start = zonedLocalToUtc(booking.date, booking.time, TIMEZONE);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  db.prepare(
    `INSERT INTO bookings (
      id, client_id, service_id, package_purchase_id, starts_at, ends_at, local_date, local_time,
      format, status, reminder_offsets, is_sample, created_at, updated_at, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[1440,60,15]', 1, ?, ?, '')`,
  ).run(
    booking.id,
    booking.clientId,
    booking.serviceId,
    booking.packageId ?? null,
    start.toISOString(),
    end.toISOString(),
    booking.date,
    booking.time,
    booking.format,
    booking.status,
    new Date().toISOString(),
    new Date().toISOString(),
  );
}

function insertSession(
  db: Database.Database,
  session: {
    id: string;
    bookingId: string;
    clientId: string;
    date: string;
    time: string;
    format: string;
    emotions: string[];
    notes: string;
  },
) {
  const occurred = zonedLocalToUtc(session.date, session.time, TIMEZONE).toISOString();
  db.prepare(
    `INSERT INTO session_records (
      id, booking_id, client_id, occurred_at, local_date, format, trapped_emotions, notes, is_sample, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  ).run(
    session.id,
    session.bookingId,
    session.clientId,
    occurred,
    session.date,
    session.format,
    JSON.stringify(session.emotions),
    session.notes,
    occurred,
    occurred,
  );
}

export function clearSampleData(db: Database.Database) {
  const tx = db.transaction(() => {
    const sampleClients = db.prepare("SELECT id FROM clients WHERE is_sample = 1").all() as { id: string }[];
    for (const client of sampleClients) {
      db.prepare("DELETE FROM messages WHERE client_id = ?").run(client.id);
      db.prepare("DELETE FROM ledger WHERE client_id = ?").run(client.id);
      db.prepare("DELETE FROM session_records WHERE client_id = ?").run(client.id);
      db.prepare("DELETE FROM bookings WHERE client_id = ?").run(client.id);
      db.prepare("DELETE FROM package_purchases WHERE client_id = ?").run(client.id);
      db.prepare("DELETE FROM notifications WHERE client_id = ?").run(client.id);
      db.prepare("DELETE FROM clients WHERE id = ?").run(client.id);
    }
    db.prepare("UPDATE settings SET sample_data = 0 WHERE id = 1").run();
  });
  tx();
}
