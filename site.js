(() => {
  "use strict";
  const form = document.getElementById("book");
  if (!form) return;
  const toEn = s => s.replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
  const date = form.elements.date;
  const d = new Date(); d.setDate(d.getDate() + 1);
  date.min = d.toISOString().slice(0, 10);
  const setErr = (name, msg) => { const e = form.querySelector(`[data-err="${name}"]`); if (e) e.textContent = msg || ""; };
  const btn = form.querySelector("button[type=submit]");
  const notice = document.getElementById("channel");
  let closed = false;

  // The booking channel is opened and closed by the owner (see /admin.html).
  // Until /api/channel answers we stay open; a closed channel is shown, never a technical error.
  const showClosed = message => {
    closed = true;
    if (notice) { notice.textContent = message; notice.hidden = false; }
    if (btn) { btn.disabled = true; btn.textContent = "القناة مقفولة دلوقتي"; }
    form.querySelectorAll("input,textarea").forEach(el => { if (el.name !== "website") el.readOnly = true; });
  };
  fetch("/api/channel", { headers: { accept: "application/json" } })
    .then(r => (r.ok ? r.json() : null))
    .then(s => { if (s && s.ok && s.open === false) showClosed(s.message || "قناة الحجز مقفولة دلوقتي."); })
    .catch(() => {});

  const check = () => {
    let ok = true;
    const name = form.elements.name.value.trim();
    const phone = toEn(form.elements.phone.value).replace(/[\s-]/g, "");
    setErr("name", name.length < 2 ? "اكتب اسمك" : ""); if (name.length < 2) ok = false;
    const phoneOk = /^(\+?20|0)?1[0125]\d{8}$/.test(phone);
    setErr("phone", phoneOk ? "" : "اكتب رقم موبايل صحيح، مثال 01012345678"); if (!phoneOk) ok = false;
    const portion = form.elements.portion.value;
    setErr("portion", portion ? "" : "اختار ربع أو نصف أو كامل"); if (!portion) ok = false;
    setErr("date", date.value ? "" : "اختار تاريخ التسليم"); if (!date.value) ok = false;
    return ok ? { name, phone, portion, date: date.value, note: form.elements.note.value.trim().slice(0, 300), website: form.elements.website.value } : null;
  };
  form.addEventListener("submit", async ev => {
    ev.preventDefault();
    if (closed) return;
    const data = check();
    if (!data) return;
    btn.disabled = true; btn.textContent = "جاري الإرسال...";
    setErr("form", "");
    try {
      const r = await fetch("/api/book", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
      if (r.status === 409) {
        const body = await r.json().catch(() => null);
        showClosed((body && body.message) || "قناة الحجز مقفولة دلوقتي.");
        return;
      }
      if (r.status === 429) { setErr("form", "طلبات كتير من جهازك. جرّب بعد ساعة أو كلمنا على واتساب."); btn.disabled = false; btn.textContent = "ابعت الحجز"; return; }
      if (!r.ok) throw new Error(String(r.status));
      form.hidden = true;
      document.getElementById("done").hidden = false;
      document.getElementById("done").scrollIntoView({ block: "start" });
    } catch (e) {
      setErr("form", "حصلت مشكلة في الإرسال. جرّب تاني أو كلمنا على واتساب.");
      btn.disabled = false; btn.textContent = "ابعت الحجز";
    }
  });
})();
