// Shared helpers for the landing functions: DB connection + booking-channel state.
// The channel row lives in public.landing_channel and is read/written only through
// the security-definer functions landing_channel_read / landing_channel_write.
const { Client } = require("pg");

const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

function connect() {
  const conn = process.env.LANDING_DATABASE_URL;
  if (!conn) return null;
  return new Client({ connectionString: conn, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 5000 });
}

const parseHM = s => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(s || ""));
  return m ? (+m[1]) * 60 + (+m[2]) : null;
};

const hhmm = s => String(s || "").slice(0, 5);

// row: {manual_closed, weekdays, open_time, close_time, now:'YYYY-MM-DDTHH:MM:SS', dow}
function stateFromRow(row) {
  const openMin = parseHM(row.open_time);
  const closeMin = parseHM(row.close_time);
  const nowMin = parseHM(String(row.now || "").slice(11, 16));
  const dow = Number(row.dow);
  const days = (row.weekdays || []).map(Number);
  const inHours = openMin != null && closeMin != null && nowMin != null && nowMin >= openMin && nowMin < closeMin;
  const open = !row.manual_closed && days.includes(dow) && inHours;

  let next = null;
  if (!open && !row.manual_closed) {
    for (let i = 0; i <= 7; i++) {
      const d = (dow + i) % 7;
      if (!days.includes(d)) continue;
      if (i === 0) {
        if (openMin != null && nowMin != null && nowMin < openMin) next = { day: DAYS[d], in_days: 0, time: hhmm(row.open_time) };
      } else {
        next = { day: DAYS[d], in_days: i, time: hhmm(row.open_time) };
      }
      if (next) break;
    }
  }

  let message = "";
  if (!open) {
    if (row.manual_closed) {
      message = "قناة الحجز مقفولة دلوقتي. هنفتحها تاني قريب، وتقدر تكلمنا على واتساب في أي وقت.";
    } else if (next) {
      const when = next.in_days === 0 ? "النهاردة" : next.in_days === 1 ? "بكرة" : "يوم " + next.day;
      message = `قناة الحجز مقفولة دلوقتي. بتفتح تاني ${when} الساعة ${next.time}.`;
    } else {
      message = "قناة الحجز مقفولة دلوقتي. تقدر تكلمنا على واتساب في أي وقت.";
    }
  }

  return {
    open,
    manual_closed: !!row.manual_closed,
    weekdays: days,
    open_time: hhmm(row.open_time),
    close_time: hhmm(row.close_time),
    next_open: next,
    message
  };
}

// Returns the current state, or null when the DB is not configured / unreachable.
async function readState(client) {
  const r = await client.query("select public.landing_channel_read() as s");
  const row = r.rows[0] && r.rows[0].s;
  return row ? stateFromRow(row) : null;
}

module.exports = { connect, readState, stateFromRow, parseHM, DAYS };
