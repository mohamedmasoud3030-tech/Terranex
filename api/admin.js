// POST /api/admin -> read or change the booking-channel state.
// Body: {password, action: "read"|"save", manual_closed?, weekdays?, open_time?, close_time?}
// The password comes from LANDING_ADMIN_PASSWORD (env only, never in the repo).
const crypto = require("node:crypto");
const { connect, readState } = require("./_lib/channel");

const bad = (res, code, error, extra) => res.status(code).json({ ok: false, error, ...(extra || {}) });
const sha = s => crypto.createHash("sha256").update(String(s), "utf8").digest();

function safeJson(s) {
  try { return JSON.parse(s); } catch { return null; }
}

module.exports = async (req, res) => {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return bad(res, 405, "method");

  const pass = process.env.LANDING_ADMIN_PASSWORD;
  if (!pass) return bad(res, 503, "admin_not_configured");

  const body = typeof req.body === "string" ? safeJson(req.body) : req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) return bad(res, 400, "invalid");
  if (typeof body.password !== "string" || !body.password) return bad(res, 400, "password");

  const given = sha(body.password);
  const expected = sha(pass);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return bad(res, 401, "unauthorized");
  }

  const client = connect();
  if (!client) return bad(res, 503, "storage_not_configured");

  try {
    await client.connect();

    if (body.action === "save") {
      const weekdays = Array.isArray(body.weekdays) ? body.weekdays.map(Number) : null;
      const openTime = String(body.open_time || "");
      const closeTime = String(body.close_time || "");
      const timeOk = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
      if (!weekdays || !weekdays.length || weekdays.some(d => !Number.isInteger(d) || d < 0 || d > 6)) {
        return bad(res, 400, "weekdays");
      }
      if (!timeOk(openTime) || !timeOk(closeTime) || openTime === closeTime) return bad(res, 400, "hours");
      if (openTime > closeTime) return bad(res, 400, "hours");

      await client.query("select public.landing_channel_write($1, $2, $3::time, $4::time)", [
        body.manual_closed === true,
        weekdays,
        openTime,
        closeTime
      ]);
    } else if (body.action !== "read") {
      return bad(res, 400, "action");
    }

    const state = await readState(client);
    if (!state) return bad(res, 503, "storage_not_configured");
    return res.status(200).json({ ok: true, state });
  } catch (e) {
    const msg = String((e && e.message) || "");
    if (/weekdays|hours|bad weekday/.test(msg)) return bad(res, 400, "invalid_config");
    return bad(res, 502, "storage_failed");
  } finally {
    client.end().catch(() => {});
  }
};
