// POST /api/book. Validates a booking and saves it as a pending row.
// Saves through the DB function public.submit_landing_booking (see db.sql). Uses the same public URL + publishable key env as the app. No service key.
const PORTIONS = ["ربع", "نصف", "كامل"];
const toEn = s => String(s).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));

module.exports = async (req, res) => {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const b = typeof req.body === "string" ? safeJson(req.body) : req.body || {};
  if (b.website) return res.status(200).json({ ok: true }); // honeypot: pretend success, save nothing
  const name = String(b.name || "").trim().slice(0, 80);
  const phone = toEn(b.phone || "").replace(/[\s-]/g, "");
  const portion = String(b.portion || "");
  const date = String(b.date || "");
  const note = String(b.note || "").trim().slice(0, 300);
  const today = new Date().toISOString().slice(0, 10);
  if (name.length < 2 || !/^(\+?20|0)?1[0125]\d{8}$/.test(phone) || !PORTIONS.includes(portion) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || date <= today) {
    return res.status(400).json({ ok: false, error: "invalid" });
  }
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return res.status(503).json({ ok: false, error: "storage_not_configured" });
  const local = "0" + phone.replace(/^\+?20/, "").replace(/^0/, "");
  const r = await fetch(`${url}/rest/v1/rpc/submit_landing_booking`, {
    method: "POST",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ p_name: name, p_phone: local, p_portion: portion, p_date: date, p_note: note }),
  });
  if (!r.ok) return res.status(502).json({ ok: false, error: "save_failed" });
  return res.status(200).json({ ok: true });
};
function safeJson(s) { try { return JSON.parse(s); } catch { return {}; } }
