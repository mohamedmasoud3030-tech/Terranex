import { readFileSync } from "node:fs";
import assert from "node:assert";
import book from "../api/book.js";
const call = async (method, body, env = {}) => {
  Object.assign(process.env, { SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "", SUPABASE_ANON_KEY: "" }, env);
  let code, out; const res = { setHeader() {}, status(c) { code = c; return this; }, json(o) { out = o; return this; } };
  await book({ method, body }, res); return { code, out };
};
const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
const good = { name: "أحمد", phone: "٠١٠١٢٣٤٥٦٧٨", portion: "نصف", date: tomorrow, note: "" };
assert.equal((await call("GET")).code, 405);
assert.equal((await call("POST", { ...good, phone: "123" })).code, 400);
assert.equal((await call("POST", { ...good, portion: "ثلث" })).code, 400);
assert.equal((await call("POST", { ...good, date: "2020-01-01" })).code, 400);
assert.equal((await call("POST", good)).code, 503);
assert.equal((await call("POST", { ...good, website: "x" })).code, 200);

// الاختيارات الجديدة: القيم من القوايم المعروفة بتبقى مقبولة، وأي قيمة غريبة بترجع 400.
const full = { ...good, order_type: "لحمة", cut_type: "كتف", cutting_style: "مكعبات", quantity_kg: "5", fulfillment: "توصيل", preferred_time: "14:00" };
assert.equal((await call("POST", full)).code, 503);
assert.equal((await call("POST", { ...full, quantity_kg: 5 })).code, 503);
assert.equal((await call("POST", { ...full, order_type: "كبدة" })).code, 400);
assert.equal((await call("POST", { ...full, cut_type: "ديل" })).code, 400);
assert.equal((await call("POST", { ...full, cutting_style: "مفروم ناعم" })).code, 400);
assert.equal((await call("POST", { ...full, fulfillment: "توصيل مجاني" })).code, 400);
assert.equal((await call("POST", { ...full, quantity_kg: "0" })).code, 400);
assert.equal((await call("POST", { ...full, quantity_kg: "0.5" })).code, 503);
assert.equal((await call("POST", { ...full, fulfillment: "delivery" })).code, 503);
assert.equal((await call("POST", { ...full, fulfillment: "استلام" })).code, 503);
assert.equal((await call("POST", { ...full, quantity_kg: "٥٠٠٠" })).code, 400);
assert.equal((await call("POST", { ...full, preferred_time: "25:00" })).code, 400);
assert.equal((await call("POST", { ...full, preferred_time: "بعد الظهر" })).code, 400);
assert.equal((await call("POST", { ...good, order_type: "", cut_type: "", quantity_kg: "", fulfillment: "" })).code, 503);
for (const f of ["index", "book", "about", "contact"]) assert(readFileSync(`${f}.html`, "utf8").includes('dir="rtl"'));
console.log("ok");
