// سكربت واحد للصفحات: الفورم (تحقق فوري + تحميل + تأكيد) والمعرض.
// مفيش مكتبات، وكل حاجة بتشتغل لو الجافاسكريبت اتأخر: الفورم ليه noscript.
(() => {
  "use strict";

  const form = document.getElementById("book");
  if (form) initForm(form);

  const lb = document.getElementById("lb");
  if (lb) initGallery(lb);

  function initForm(form) {
    const toEn = s => s.replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
    const el = n => form.elements[n];
    const btn = form.querySelector("button[type=submit]");
    const label = btn.querySelector(".btn-label");
    const notice = document.getElementById("channel");
    const done = document.getElementById("done");
    const date = el("date");
    const touched = {};
    let closed = false;
    let busy = false;

    const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const minDate = iso(tomorrow);
    date.min = minDate;

    const setErr = (name, msg) => {
      const box = form.querySelector('[data-err="' + name + '"]');
      if (box) box.textContent = msg || "";
      const holder = name === "portion" ? form.querySelector("fieldset") : el(name) && el(name).closest(".field");
      if (holder) holder.classList.toggle("bad", !!msg);
      if (name !== "form") {
        // «portion» مجموعة راديو مش عنصر واحد، فبتتعلّم على كل واحد لوحده.
        const nodes = name === "portion" ? form.querySelectorAll('input[name="portion"]') : [el(name)];
        nodes.forEach(n => { if (n && n.setAttribute) n.setAttribute("aria-invalid", msg ? "true" : "false"); });
      }
    };

    const rules = {
      name() {
        const v = el("name").value.trim();
        if (v.length < 2) return "اكتب اسمك (حرفين على الأقل)";
        if (v.length > 80) return "الاسم طويل أوي، اختصره";
        return "";
      },
      phone() {
        const v = toEn(el("phone").value).replace(/[\s-]/g, "");
        if (!v) return "اكتب رقم الموبايل";
        if (!/^(\+?20|0)?1[0125]\d{8}$/.test(v)) return "الرقم مش مظبوط. مثال: 01012345678";
        return "";
      },
      portion() { return el("portion").value ? "" : "اختار ربع أو نصف أو كامل"; },
      date() {
        const v = date.value;
        if (!v) return "اختار تاريخ التسليم";
        if (v < minDate) return "اختار تاريخ بعد النهاردة";
        return "";
      },
      note() { return el("note").value.length > 300 ? "الملاحظة طويلة أوي (٣٠٠ حرف)" : ""; }
    };

    const check = name => {
      const msg = rules[name] ? rules[name]() : "";
      setErr(name, msg);
      return !msg;
    };

    ["name", "phone", "note"].forEach(n => {
      el(n).addEventListener("blur", () => { touched[n] = true; check(n); });
      el(n).addEventListener("input", () => { if (touched[n]) check(n); });
    });
    date.addEventListener("change", () => { touched.date = true; check("date"); });
    date.addEventListener("blur", () => { touched.date = true; check("date"); });
    form.querySelectorAll('input[name="portion"]').forEach(r =>
      r.addEventListener("change", () => { touched.portion = true; check("portion"); }));

    const data = () => ({
      name: el("name").value.trim(),
      phone: toEn(el("phone").value).replace(/[\s-]/g, ""),
      portion: el("portion").value,
      date: date.value,
      note: el("note").value.trim().slice(0, 300),
      website: el("website").value
    });

    const loading = on => {
      busy = on;
      form.setAttribute("aria-busy", on ? "true" : "false");
      btn.disabled = on;
      btn.classList.toggle("loading", on);
      label.textContent = on ? "بنبعت الحجز..." : "ابعت الحجز";
    };

    // القناة بتفتح وتتقفل من عند صاحب المزرعة (admin.html). لحد ما /api/channel يرد إحنا مفتوحين.
    const showClosed = message => {
      closed = true;
      if (notice) { notice.textContent = message; notice.hidden = false; }
      if (btn) { btn.disabled = true; label.textContent = "القناة مقفولة دلوقتي"; }
      form.querySelectorAll("input,textarea").forEach(i => { if (i.name !== "website") i.readOnly = true; });
    };
    fetch("/api/channel", { headers: { accept: "application/json" } })
      .then(r => (r.ok ? r.json() : null))
      .then(s => { if (s && s.ok && s.open === false) showClosed(s.message || "قناة الحجز مقفولة دلوقتي."); })
      .catch(() => {});

    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      if (closed || busy) return;
      setErr("form", "");
      ["name", "phone", "portion", "date", "note"].forEach(n => { touched[n] = true; });
      const bad = ["name", "phone", "portion", "date", "note"].filter(n => !check(n));
      if (bad.length) {
        const first = bad[0] === "portion" ? form.querySelector('input[name="portion"]') : el(bad[0]);
        if (first) first.focus();
        return;
      }
      loading(true);
      try {
        const r = await fetch("/api/book", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data()) });
        if (r.status === 409) {
          const body = await r.json().catch(() => null);
          showClosed((body && body.message) || "قناة الحجز مقفولة دلوقتي.");
          loading(false);
          return;
        }
        if (r.status === 429) { setErr("form", "طلبات كتير من جهازك. جرّب بعد ساعة أو كلمنا على واتساب."); loading(false); return; }
        if (!r.ok) throw new Error(String(r.status));
        const d = data();
        done.querySelector('[data-sum="name"]').textContent = d.name;
        done.querySelector('[data-sum="portion"]').textContent = d.portion;
        done.querySelector('[data-sum="date"]').textContent = d.date;
        form.hidden = true;
        done.hidden = false;
        done.focus();
        done.scrollIntoView({ block: "center" });
        loading(false);
      } catch (e) {
        setErr("form", "حصلت مشكلة في الإرسال. جرّب تاني أو كلمنا على واتساب.");
        loading(false);
      }
    });
  }

  function initGallery(lb) {
    const img = lb.querySelector("img");
    const cap = lb.querySelector(".cap");
    const close = lb.querySelector(".lb-close");
    const shut = () => {
      if (typeof lb.close === "function" && lb.open) lb.close();
      else lb.removeAttribute("open");
      img.removeAttribute("src");
    };
    document.querySelectorAll(".gal-item").forEach(b => {
      b.addEventListener("click", () => {
        const small = b.querySelector("img");
        img.src = b.dataset.full;
        img.alt = small ? small.alt : "";
        cap.textContent = b.dataset.cap || "";
        if (typeof lb.showModal === "function") lb.showModal();
        else lb.setAttribute("open", "");
        if (close) close.focus();
      });
    });
    if (close) close.addEventListener("click", shut);
    lb.addEventListener("click", ev => { if (ev.target === lb) shut(); });
  }
})();
