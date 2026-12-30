import { hashPin, DEFAULT_PIN } from "./auth";
import { DEFAULT_EMAIL, DEFAULT_PHONE, DEFAULT_SERVICE_AREA, isPlaceholderEmail, isPlaceholderPhone } from "./placeholders";
import { Queryable, withTransaction } from "./db";
import { addDays, localDate, zonedLocalToUtc } from "./time";

const TIMEZONE = "America/Denver";

export const SERVICE_CATALOG_VERSION = "2026-12-30-checkin-description";

const CHECKIN_DESCRIPTION =
  "The check in option is for anyone who's had their work done and wants to check in on a specific topic or do a touch up after their sessions. It's for fine tuning and following up.";

export const CURRENT_SERVICES = [
  ["svc-session-30", "30-Minute Session", "", "individual", 30, 4000, 1, null, 1, 1, 1, 1],
  ["svc-pack-3", "3 Sessions (30 min each)", "", "package", 30, 10500, 3, 12000, 1, 1, 1, 2],
  ["svc-pack-10", "10 Sessions (30 min each)", "", "package", 30, 32000, 10, 40000, 1, 1, 1, 3],
  ["svc-checkin-15", "15-Minute Check-In", CHECKIN_DESCRIPTION, "individual", 15, 2000, 1, null, 1, 1, 1, 4],
] as const;

const LEGACY_SERVICE_MAP: Record<string, string> = {
  "svc-individual": "svc-session-30",
  "svc-pack3": "svc-pack-3",
  "svc-pack5": "svc-pack-10",
};

const paymentOptions = [
  {
    id: "venmo",
    label: "Venmo",
    handle: "@Madelyn-Rowley-1",
    url: "https://venmo.com/u/Madelyn-Rowley-1",
    instructions: "Send payment with Venmo.",
  },
  {
    id: "zelle",
    label: "Zelle",
    handle: "",
    url: "",
    instructions: "Add your Zelle email or phone in Settings before sharing payment details with clients.",
  },
  {
    id: "cashapp",
    label: "Cash App",
    handle: "",
    url: "",
    instructions: "Add your Cash App handle in Settings before sharing payment details with clients.",
  },
  {
    id: "paypal",
    label: "PayPal",
    handle: "",
    url: "",
    instructions: "Add your PayPal link in Settings before sharing payment details with clients.",
  },
  {
    id: "card",
    label: "Card",
    handle: "",
    url: "",
    instructions: "Add a card payment link in Settings if you want clients to pay by card.",
  },
];

export async function seedIfNeeded(db: Queryable) {
  const existing = await db.get("SELECT id FROM settings WHERE id = 1");
  if (existing) return;
  await seedAll(db);
}

export async function syncServiceCatalog(db: Queryable) {
  const applied = await db.get<{ value: string }>("SELECT value FROM meta WHERE key = 'service_catalog'");
  if (applied?.value === SERVICE_CATALOG_VERSION) return;

  if (applied?.value === "2026-12-30-four-options") {
    await db.run("UPDATE services SET description = ? WHERE id = ?", [CHECKIN_DESCRIPTION, "svc-checkin-15"]);
    await db.run(
      "INSERT INTO meta(key, value) VALUES('service_catalog', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [SERVICE_CATALOG_VERSION],
    );
    return;
  }

  for (const service of CURRENT_SERVICES) {
    await db.run(
      `INSERT INTO services (
        id, name, description, kind, duration_minutes, price_cents, session_count, compare_at_cents,
        allow_phone, allow_in_person, enabled, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        description = excluded.description,
        kind = excluded.kind,
        duration_minutes = excluded.duration_minutes,
        price_cents = excluded.price_cents,
        session_count = excluded.session_count,
        compare_at_cents = excluded.compare_at_cents,
        allow_phone = excluded.allow_phone,
        allow_in_person = excluded.allow_in_person,
        enabled = excluded.enabled,
        sort_order = excluded.sort_order`,
      [...service],
    );
  }

  for (const [legacyId, nextId] of Object.entries(LEGACY_SERVICE_MAP)) {
    await db.run("UPDATE bookings SET service_id = ? WHERE service_id = ?", [nextId, legacyId]);
    await db.run("UPDATE package_purchases SET service_id = ? WHERE service_id = ?", [nextId, legacyId]);
    await db.run("DELETE FROM services WHERE id = ?", [legacyId]);
  }

  const sampleBookings = await db.all<{ id: string; starts_at: string; service_id: string }>(
    "SELECT id, starts_at, service_id FROM bookings WHERE is_sample = 1",
  );
  for (const booking of sampleBookings) {
    const service = CURRENT_SERVICES.find((item) => item[0] === booking.service_id);
    const duration = service ? Number(service[4]) : 30;
    const end = new Date(new Date(booking.starts_at).getTime() + duration * 60_000).toISOString();
    await db.run("UPDATE bookings SET ends_at = ? WHERE id = ?", [end, booking.id]);
  }

  await db.run(
    "INSERT INTO meta(key, value) VALUES('service_catalog', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [SERVICE_CATALOG_VERSION],
  );
}

export async function seedAll(db?: Queryable) {
  const run = async (tx: Queryable) => {
    const now = new Date().toISOString();
    const today = localDate(TIMEZONE);
    const current = await tx.get<{
      pin_hash: string;
      phone: string;
      email: string;
      seal_path: string;
      photo_path: string;
      docket_key_sha256: string;
      payment_options: string;
      sms_webhook_url: string;
      practitioner_name: string;
      business_name: string;
      tagline: string;
      description: string;
      service_area: string;
      timezone: string;
      notify_browser: number;
      cutoff_hour: number;
      cutoff_minute: number;
      pin_must_change: number;
      profile_published: number;
    }>("SELECT * FROM settings WHERE id = 1");

    await tx.run("DELETE FROM notifications");
    await tx.run("DELETE FROM messages");
    await tx.run("DELETE FROM ledger");
    await tx.run("DELETE FROM session_records");
    await tx.run("DELETE FROM bookings");
    await tx.run("DELETE FROM package_purchases");
    await tx.run("DELETE FROM clients");
    await tx.run("DELETE FROM availability_overrides");
    await tx.run("DELETE FROM weekly_availability");
    await tx.run("DELETE FROM services");
    await tx.run("DELETE FROM settings");

    await tx.run(
      `INSERT INTO settings (
        id, practitioner_name, business_name, tagline, description, phone, email, service_area,
        timezone, pin_hash, seal_path, photo_path, docket_key_sha256, payment_options, sms_webhook_url, notify_browser, sample_data,
        cutoff_hour, cutoff_minute, pin_must_change, profile_published
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [
        current?.practitioner_name ?? "Madelyn Rowley",
        current?.business_name ?? "Heart Remedy",
        current?.tagline ?? "Emotion Code healing",
        current?.description ??
          "Heart Remedy is a calm place to release trapped emotions and return to the ease your heart already knows. Through the Emotion Code, Madelyn helps you find and let go of emotions stored in the body, so you can feel clearer, softer, and more like yourself.",
        current?.phone && !isPlaceholderPhone(current.phone) ? current.phone : DEFAULT_PHONE,
        current?.email && !isPlaceholderEmail(current.email) ? current.email : DEFAULT_EMAIL,
        current?.service_area && !/wasatch/i.test(current.service_area) ? current.service_area : DEFAULT_SERVICE_AREA,
        current?.timezone ?? TIMEZONE,
        current?.pin_hash ?? hashPin(DEFAULT_PIN),
        current?.seal_path ?? "/seal/official-seal.png",
        current?.photo_path ?? "/profile/madelyn-profile.jpg",
        current?.docket_key_sha256 ?? "",
        current?.payment_options ?? JSON.stringify(paymentOptions),
        current?.sms_webhook_url ?? "",
        current?.notify_browser ?? 1,
        current?.cutoff_hour ?? 21,
        current?.cutoff_minute ?? 0,
        current ? Number(current.pin_must_change) : 1,
        current ? Number(current.profile_published) : 0,
      ],
    );

    const services = CURRENT_SERVICES;
    for (const service of services) {
      await tx.run(
        `INSERT INTO services (
          id, name, description, kind, duration_minutes, price_cents, session_count, compare_at_cents,
          allow_phone, allow_in_person, enabled, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [...service],
      );
    }

    const windows = [
      [1, "10:00", "18:00"],
      [2, "10:00", "18:00"],
      [3, "10:00", "18:00"],
      [4, "10:00", "18:00"],
      [5, "10:00", "17:00"],
      [6, "10:00", "14:00"],
    ];
    for (const [index, window] of windows.entries()) {
      await tx.run("INSERT INTO weekly_availability (id, weekday, start_time, end_time) VALUES (?, ?, ?, ?)", [
        `win-${index + 1}`,
        window[0],
        window[1],
        window[2],
      ]);
    }

    const clients = [
      ["cli-elena", "Elena Vasquez", "elena@example.com", "(801) 555-0142", "1842", addDays(today, -62), "Prefers morning phone sessions.", 1],
      ["cli-jordan", "Jordan Hale", "jordan@example.com", "(801) 555-0198", "3901", addDays(today, -28), "Asked about in-person if travel works.", 1],
      ["cli-priya", "Priya Shah", "priya@example.com", "(801) 555-0177", "5520", addDays(today, -14), "On the 3-session package.", 1],
    ];
    for (const client of clients) {
      await tx.run(
        `INSERT INTO clients (id, name, email, phone, access_code, start_date, notes, is_sample, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [...client, now],
      );
    }

    const past1 = addDays(today, -21);
    const past2 = addDays(today, -10);
    const past3 = addDays(today, -4);
    const upcoming = addDays(today, 3);
    const upcoming2 = addDays(today, 5);

    await insertBooking(tx, {
      id: "bkg-elena-1",
      clientId: "cli-elena",
      serviceId: "svc-session-30",
      date: past1,
      time: "10:00",
      format: "phone",
      status: "completed",
      durationMinutes: 30,
    });
    await insertBooking(tx, {
      id: "bkg-elena-2",
      clientId: "cli-elena",
      serviceId: "svc-session-30",
      date: past2,
      time: "11:00",
      format: "phone",
      status: "completed",
    });
    await insertBooking(tx, {
      id: "bkg-jordan-1",
      clientId: "cli-jordan",
      serviceId: "svc-session-30",
      date: past3,
      time: "15:00",
      format: "in_person",
      status: "completed",
      durationMinutes: 30,
    });
    await insertBooking(tx, {
      id: "bkg-priya-1",
      clientId: "cli-priya",
      serviceId: "svc-pack-3",
      packageId: "pkg-priya",
      date: past2,
      time: "14:00",
      format: "phone",
      status: "completed",
    });
    await insertBooking(tx, {
      id: "bkg-elena-up",
      clientId: "cli-elena",
      serviceId: "svc-session-30",
      date: upcoming,
      time: "10:00",
      format: "phone",
      status: "scheduled",
      durationMinutes: 30,
    });
    await insertBooking(tx, {
      id: "bkg-priya-up",
      clientId: "cli-priya",
      serviceId: "svc-pack-3",
      packageId: "pkg-priya",
      date: upcoming2,
      time: "13:00",
      format: "in_person",
      status: "scheduled",
    });

    await tx.run(
      `INSERT INTO package_purchases (id, client_id, service_id, sessions_total, sessions_used, price_cents, created_at)
       VALUES ('pkg-priya', 'cli-priya', 'svc-pack-3', 3, 2, 10500, ?)`,
      [now],
    );

    await insertSession(tx, {
      id: "ses-elena-1",
      bookingId: "bkg-elena-1",
      clientId: "cli-elena",
      date: past1,
      time: "10:00",
      format: "phone",
      emotions: ["Heartache", "Grief", "Love Unreceived"],
      notes: "Elena felt a softening around an old goodbye. We released three trapped emotions and closed with grounding breath.",
    });
    await insertSession(tx, {
      id: "ses-elena-2",
      bookingId: "bkg-elena-2",
      clientId: "cli-elena",
      date: past2,
      time: "11:00",
      format: "phone",
      emotions: ["Overwhelm", "Unsupported"],
      notes: "Two emotions released. Elena noticed more space in her chest and a quieter mind afterward.",
    });
    await insertSession(tx, {
      id: "ses-jordan-1",
      bookingId: "bkg-jordan-1",
      clientId: "cli-jordan",
      date: past3,
      time: "15:00",
      format: "in_person",
      emotions: ["Anger", "Betrayal", "Conflict", "Worthless"],
      notes: "In-person session. Four trapped emotions released. Jordan asked to keep notes simple and practical.",
    });
    await insertSession(tx, {
      id: "ses-priya-1",
      bookingId: "bkg-priya-1",
      clientId: "cli-priya",
      date: past2,
      time: "14:00",
      format: "phone",
      emotions: ["Anxiety", "Fear", "Vulnerability"],
      notes: "First package session. Three emotions released. Priya felt lighter and more settled by the end.",
    });

    await tx.run(
      `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ["led-e1", "cli-elena", "charge", 8500, "Individual session", "", "bkg-elena-1", null, now],
    );
    await tx.run(
      `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ["led-e2", "cli-elena", "charge", 8500, "Individual session", "", "bkg-elena-2", null, now],
    );
    await tx.run(
      `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ["led-e3", "cli-elena", "charge", 8500, "Upcoming individual session", "", "bkg-elena-up", null, now],
    );
    await tx.run(
      `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ["led-e4", "cli-elena", "payment", 25500, "Payment received", "Venmo", null, null, now],
    );
    await tx.run(
      `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ["led-j1", "cli-jordan", "charge", 8500, "In-person individual session", "", "bkg-jordan-1", null, now],
    );
    await tx.run(
      `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ["led-p1", "cli-priya", "charge", 22500, "3-Session Package", "", null, "pkg-priya", now],
    );
    await tx.run(
      `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ["led-p2", "cli-priya", "payment", 15000, "Partial payment", "Zelle", null, null, now],
    );

    await tx.run(`INSERT INTO messages (id, client_id, sender, body, created_at, read_at) VALUES (?, ?, ?, ?, ?, ?)`, [
      "msg-1",
      "cli-elena",
      "client",
      "Hi Madelyn, thank you for last time. I slept so much better. Could we keep the next session on the phone?",
      new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
      new Date(Date.now() - 1000 * 60 * 60 * 25).toISOString(),
    ]);
    await tx.run(`INSERT INTO messages (id, client_id, sender, body, created_at, read_at) VALUES (?, ?, ?, ?, ?, ?)`, [
      "msg-2",
      "cli-elena",
      "practitioner",
      "Of course, Elena. I have you on the phone for the upcoming session. Text me if anything shifts.",
      new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
      new Date(Date.now() - 1000 * 60 * 60 * 23).toISOString(),
    ]);
    await tx.run(`INSERT INTO messages (id, client_id, sender, body, created_at, read_at) VALUES (?, ?, ?, ?, ?, ?)`, [
      "msg-3",
      "cli-jordan",
      "client",
      "Hi Madelyn, I have an Emotion Code question about a heaviness that came up after our session. Is that common?",
      new Date(Date.now() - 1000 * 60 * 40).toISOString(),
      null,
    ]);

    await tx.run(
      `INSERT INTO notifications (id, kind, title, body, client_id, created_at, read_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        "ntf-1",
        "message",
        "Jordan Hale sent a message",
        "Hi Madelyn, I have an Emotion Code question about a heaviness that came up after our session. Is that common?",
        "cli-jordan",
        new Date(Date.now() - 1000 * 60 * 40).toISOString(),
        null,
      ],
    );

    await tx.run(
      "INSERT INTO meta(key, value) VALUES('sync_revision', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    );
    await tx.run("INSERT INTO meta(key, value) VALUES('seeded', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value");
    await tx.run(
      "INSERT INTO meta(key, value) VALUES('service_catalog', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [SERVICE_CATALOG_VERSION],
    );
  };

  if (db) {
    await run(db);
    return;
  }
  await withTransaction(run);
}

async function insertBooking(
  db: Queryable,
  booking: {
    id: string;
    clientId: string;
    serviceId: string;
    packageId?: string;
    date: string;
    time: string;
    format: string;
    status: string;
    durationMinutes?: number;
  },
) {
  const start = zonedLocalToUtc(booking.date, booking.time, TIMEZONE);
  const end = new Date(start.getTime() + (booking.durationMinutes ?? 30) * 60 * 1000);
  await db.run(
    `INSERT INTO bookings (
      id, client_id, service_id, package_purchase_id, starts_at, ends_at, local_date, local_time,
      format, status, reminder_offsets, is_sample, created_at, updated_at, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[1440,60,15]', 1, ?, ?, '')`,
    [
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
    ],
  );
}

async function insertSession(
  db: Queryable,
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
  await db.run(
    `INSERT INTO session_records (
      id, booking_id, client_id, occurred_at, local_date, format, trapped_emotions, notes, is_sample, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    [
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
    ],
  );
}

export async function clearSampleData() {
  await withTransaction(async (db) => {
    const sampleClients = await db.all<{ id: string }>("SELECT id FROM clients WHERE is_sample = 1");
    for (const client of sampleClients) {
      await db.run("DELETE FROM messages WHERE client_id = ?", [client.id]);
      await db.run("DELETE FROM ledger WHERE client_id = ?", [client.id]);
      await db.run("DELETE FROM session_records WHERE client_id = ?", [client.id]);
      await db.run("DELETE FROM bookings WHERE client_id = ?", [client.id]);
      await db.run("DELETE FROM package_purchases WHERE client_id = ?", [client.id]);
      await db.run("DELETE FROM notifications WHERE client_id = ?", [client.id]);
      await db.run("DELETE FROM clients WHERE id = ?", [client.id]);
    }
    await db.run("UPDATE settings SET sample_data = 0 WHERE id = 1");
  });
}
