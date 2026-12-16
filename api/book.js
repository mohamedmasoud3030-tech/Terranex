// POST /api/book. Server-side only. Validates, rate-limits per IP, saves a pending row in landing_bookings.
// Env (server only, never sent to the browser): LANDING_DATABASE_URL = connection string of the DB role landing_writer,
// which can only INSERT into landing_bookings and read ip_hash/created_at there. No other table, no service key.
const crypto = require("node:crypto");
const { Client } = require("pg");
const { readState } = require("./_lib/channel");
const ALLOWED = ["name", "phone", "portion", "date", "note", "website",
  "order_type", "cut_type", "cutting_style", "quantity_kg", "fulfillment", "preferred_time"];
const PORTIONS = ["ربع", "نصف", "كامل", "بالكيلو"];
const ORDER_TYPES = ["لحمة", "خروف كامل", "ذبيحة", "مصنّعات"];
const CUT_TYPES = ["كتف", "رقبة", "ضلوع", "فخذ", "موزة", "ريش"];
const CUTTING_STYLES = ["مكعبات", "شرائح", "مفروم", "صحيح", "حسب الطلب"];
// القاعدة في قاعدة البيانات: fulfillment لازم يكون pickup أو delivery (زي دالة submit_landing_booking).
// الفورم بيبعت عربي، والـAPI بيحوّله للإنجليزي قبل التخزين.
const FULFILLMENT_MAP = { "استلام": "pickup", "توصيل": "delivery", pickup: "pickup", delivery: "delivery" };
const LIMIT = 5, WINDOW_MS = 3600 * 1000;
const toEn = s => String(s).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
const bad = (res, code, error) => res.status(code).json({ ok: false, error });
// قيمة من قايمة معروفة: فاضية = null، وغير كده لازم تكون من القايمة.
const oneOf = (v, list) => {
  const s = String(v == null ? "" : v).trim();
  if (!s) return { value: null };
  return list.includes(s) ? { value: s } : { error: true };
};

module.exports = async (req, res) => {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return bad(res, 405, "method");
  const b = typeof req.body === "string" ? safeJson(req.body) : req.body;
  if (!b || typeof b !== "object" || Array.isArray(b)) return bad(res, 400, "invalid");
  if (Object.keys(b).some(k => !ALLOWED.includes(k))) return bad(res, 400, "extra_field");
  if (Object.entries(b).some(([k, v]) => typeof v !== "string" && !(k === "quantity_kg" && typeof v === "number"))) return bad(res, 400, "invalid");
  if (b.website) return res.status(200).json({ ok: true }); // honeypot: pretend success, save nothing
  const name = b.name.trim(), note = (b.note || "").trim();
  const phone = toEn(b.phone || "").replace(/[\s-]/g, "");
  const portion = b.portion, date = b.date || "";
  const today = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10); // Cairo date, close enough
  if (name.length < 2 || name.length > 80 || note.length > 300 || !/^(\+?20|0)?1[0125]\d{8}$/.test(phone) ||
      !PORTIONS.includes(portion) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date <= today || date > "2027-12-31") {
    return bad(res, 400, "invalid");
  }

  // الاختيارات الجديدة: كلها اختيارية في السيرفر عشان أي صفحة قديمة عند عميل ما تفقدش الحجز،
  // والقيم اللي بتيجي لازم تكون من القوايم المعروفة.
  const orderType = oneOf(b.order_type, ORDER_TYPES);
  const cutType = oneOf(b.cut_type, CUT_TYPES);
  const cuttingStyle = oneOf(b.cutting_style, CUTTING_STYLES);
  const rawFulfillment = String(b.fulfillment == null ? "" : b.fulfillment).trim();
  const fulfillment = { value: rawFulfillment ? (FULFILLMENT_MAP[rawFulfillment] || null) : null };
  if (rawFulfillment && !fulfillment.value) fulfillment.error = true;
  if (orderType.error || cutType.error || cuttingStyle.error || fulfillment.error) return bad(res, 400, "invalid");
  let quantity = null;
  const rawQty = toEn(String(b.quantity_kg == null ? "" : b.quantity_kg)).trim();
  if (rawQty) {
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(rawQty)) return bad(res, 400, "invalid");
    const n = Number(rawQty);
    if (!(n > 0 && n <= 500)) return bad(res, 400, "invalid");
    quantity = rawQty;
  }
  if (portion === "بالكيلو" && !quantity) return bad(res, 400, "invalid");
  let preferredTime = null;
  const rawTime = String(b.preferred_time == null ? "" : b.preferred_time).trim();
  if (rawTime) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime)) return bad(res, 400, "invalid");
    preferredTime = rawTime;
  }

  const conn = process.env.LANDING_DATABASE_URL;
  if (!conn) return bad(res, 503, "storage_not_configured");
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
  const ipHash = crypto.createHmac("sha256", conn).update(ip).digest("hex").slice(0, 32);
  const local = "0" + phone.replace(/^\+?20/, "").replace(/^0/, "");
  const client = new Client({ connectionString: conn, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    // The booking channel can be closed by the owner (hours or a manual switch).
    // If the state cannot be read we stay open, so a DB hiccup never blocks a booking.
    let state = null;
    try { state = await readState(client); } catch { state = null; }
    if (state && !state.open) {
      return res.status(409).json({ ok: false, error: "closed", message: state.message });
    }
    const params = [name, local, portion, date, note || null, ipHash, LIMIT,
      orderType.value, cutType.value, cuttingStyle.value, quantity, fulfillment.value, preferredTime];
    // One statement: insert only if this IP has fewer than LIMIT bookings in the last hour.
    const withExtras =
      `insert into public.landing_bookings
         (name, phone, portion, delivery_date, note, ip_hash,
          order_type, cut_type, cutting_style, quantity_kg, fulfillment, preferred_time)
       select $1, $2, $3, $4::date, $5, $6, $8, $9, $10, $11, $12, $13
       where (select count(*) from public.landing_bookings where ip_hash = $6 and created_at > now() - interval '1 hour') < $7
       returning 1`;
    // لو الأعمدة الجديدة لسه ما اتعملتش في قاعدة البيانات، الحجز بيتسجل بالحقول الأساسية
    // بدل ما يضيع من العميل.
    const base =
      `insert into public.landing_bookings (name, phone, portion, delivery_date, note, ip_hash)
       select $1, $2, $3, $4::date, $5, $6
       where (select count(*) from public.landing_bookings where ip_hash = $6 and created_at > now() - interval '1 hour') < $7
       returning 1`;
    const hasExtras = !!(orderType.value || cutType.value || cuttingStyle.value || quantity || fulfillment.value || preferredTime);
    // الاستعلام الأساسي بياخد ٧ باراميترات بس، فلازم نقص الباقي (زيادة عدد الباراميترات بتفشل الإدخال).
    const baseParams = params.slice(0, 7);
    let r;
    try {
      r = await client.query(hasExtras ? withExtras : base, hasExtras ? params : baseParams);
    } catch (e) {
      const code = e && e.code;
      // 42703 = عمود مش موجود، 42804/22P02 = نوع القيمة مش مطابق للعمود
      if (hasExtras && (code === "42703" || code === "42804" || code === "22P02")) {
        r = await client.query(base, baseParams);
      } else {
        throw e;
      }
    }
    if (r.rowCount === 0) return bad(res, 429, "rate_limited");
    return res.status(200).json({ ok: true });
  } catch (e) {
    return bad(res, 502, "save_failed");
  } finally {
    client.end().catch(() => {});
  }
};
function safeJson(s) { try { return JSON.parse(s); } catch { return null; } }
