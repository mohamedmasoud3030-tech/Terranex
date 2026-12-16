// سكربت واحد للصفحات: الفورم (أزرار اختيار + تحقق فوري + تحميل + تأكيد) والمعرض.
// مفيش مكتبات، والفورم ليه noscript لو الجافاسكريبت اتأخر.
(() => {
  "use strict";

  const form = document.getElementById("book");
  if (form) initForm(form);

  const lb = document.getElementById("lb");
  if (lb) initGallery(lb);

  initCopy();

  // زرار الحجز الثابت بيظهر بعد ما العميل ينزل تحت الهيرو، عشان ما يبقاش مكرر مع زرار الهيرو.
  const sticky = document.querySelector(".sticky-cta");
  if (sticky) {
    const hero = document.querySelector(".hero");
    const at = () => (hero ? hero.offsetHeight * 0.72 : 420);
    const sync = () => sticky.classList.toggle("show", window.scrollY > at());
    window.addEventListener("scroll", sync, { passive: true });
    sync();
  }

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

    const group = n => form.querySelector('[data-set="' + n + '"]');

    const setErr = (name, msg) => {
      const box = form.querySelector('[data-err="' + name + '"]');
      if (box) box.textContent = msg || "";
      const holder = group(name) || (el(name) && el(name).closest && el(name).closest(".field"));
      if (holder) holder.classList.toggle("bad", !!msg);
      if (name !== "form") {
        // مجموعات الراديو مش عنصر واحد، فبتتعلّم على كل واحد لوحده.
        const nodes = group(name) ? group(name).querySelectorAll('input[type=radio]') : [el(name)];
        nodes.forEach(n => { if (n && n.setAttribute) n.setAttribute("aria-invalid", msg ? "true" : "false"); });
      }
    };

    // الأقسام اللي بتظهر وتختفي حسب نوع الطلب
    const syncVisibility = () => {
      const type = el("order_type").value;
      const needCut = type === "لحمة";
      const byKilo = el("portion").value === "بالكيلو";
      const cutSet = group("cut_type");
      const kiloField = document.getElementById("kilo");
      if (cutSet) {
        cutSet.hidden = !needCut;
        if (!needCut) { form.querySelectorAll('input[name="cut_type"]').forEach(r => { r.checked = false; }); setErr("cut_type", ""); }
      }
      if (kiloField) {
        kiloField.hidden = !byKilo;
        if (!byKilo) { el("quantity_kg").value = ""; setErr("quantity_kg", ""); }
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
      order_type() { return el("order_type").value ? "" : "اختار نوع الطلب"; },
      portion() { return el("portion").value ? "" : "اختار ربع أو نص أو كامل أو بالكيلو"; },
      cut_type() {
        if (el("order_type").value !== "لحمة") return "";
        return el("cut_type").value ? "" : "اختار نوع القطعة";
      },
      cutting_style() { return ""; },
      quantity_kg() {
        if (el("portion").value !== "بالكيلو") return "";
        const raw = toEn(el("quantity_kg").value).trim();
        if (!raw) return "اكتب الكمية بالكيلو";
        const n = Number(raw);
        if (!isFinite(n) || n < 0.5) return "أقل كمية نصف كيلو";
        if (n > 500) return "الكمية كبيرة أوي، كلمنا على واتساب";
        return "";
      },
      fulfillment() { return el("fulfillment").value ? "" : "اختار استلام ولا توصيل"; },
      preferred_time() { return ""; },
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

    ["name", "phone", "note", "quantity_kg"].forEach(n => {
      el(n).addEventListener("blur", () => { touched[n] = true; check(n); });
      el(n).addEventListener("input", () => { if (touched[n]) check(n); });
    });
    date.addEventListener("change", () => { touched.date = true; check("date"); });
    date.addEventListener("blur", () => { touched.date = true; check("date"); });
    form.querySelectorAll('input[type=radio]').forEach(r =>
      r.addEventListener("change", () => {
        const n = r.name;
        touched[n] = true;
        if (n === "order_type") { syncVisibility(); check("cut_type"); }
        if (n === "portion") {
          syncVisibility();
          setErr("quantity_kg", "");
          if (el("portion").value === "بالكيلو") el("quantity_kg").focus();
        }
        check(n);
      }));

    const data = () => ({
      name: el("name").value.trim(),
      phone: toEn(el("phone").value).replace(/[\s-]/g, ""),
      portion: el("portion").value,
      order_type: el("order_type").value,
      cut_type: el("cut_type").value,
      cutting_style: el("cutting_style").value,
      quantity_kg: el("portion").value === "بالكيلو" ? toEn(el("quantity_kg").value).trim() : "",
      fulfillment: el("fulfillment").value,
      preferred_time: el("preferred_time").value,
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

    syncVisibility();

    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      if (closed || busy) return;
      setErr("form", "");
      const fields = ["name", "phone", "order_type", "portion", "cut_type", "quantity_kg", "fulfillment", "date", "note"];
      fields.forEach(n => { touched[n] = true; });
      const bad = fields.filter(n => !check(n));
      if (bad.length) {
        const first = group(bad[0]) ? group(bad[0]).querySelector("input") : el(bad[0]);
        if (first && first.focus) first.focus();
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
        const timePick = form.querySelector('input[name="preferred_time"]:checked');
        done.querySelector('[data-sum="name"]').textContent = d.name;
        done.querySelector('[data-sum="order_type"]').textContent = [d.order_type, d.cutting_style].filter(Boolean).join(" · ");
        done.querySelector('[data-sum="cut"]').textContent = d.cut_type || "—";
        done.querySelector('[data-sum="quantity"]').textContent = d.portion + (d.quantity_kg ? " · " + d.quantity_kg + " كجم" : "");
        done.querySelector('[data-sum="fulfillment"]').textContent = [d.fulfillment, timePick ? timePick.dataset.label : ""].filter(Boolean).join(" · ");
        done.querySelector('[data-sum="date"]').textContent = d.date;
        const payWa = done.querySelector(".pay-wa");
        if (payWa && payWa.dataset.base) {
          const qty = d.portion + (d.quantity_kg ? " · " + d.quantity_kg + " كجم" : "");
          payWa.href = payWa.dataset.base + "?text=" + encodeURIComponent("السلام عليكم، أنا " + d.name + "، حوّلت مبلغ الحجز (" + qty + ") وبعتلك صورة التحويل");
        }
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

  // زرار نسخ رقم الدفع: كليب بورد، ولو المتصفح رفض أو اتعلق بنعمل نسخ يدوي.
  function initCopy() {
    document.querySelectorAll(".pay-copy").forEach(b => {
      b.addEventListener("click", () => {
        const v = b.dataset.copy || "";
        let settled = false;
        const finish = ok => {
          if (settled) return;
          settled = true;
          b.textContent = ok ? "اتنسخ" : "حدده بصباعك";
          b.classList.toggle("ok", ok);
          clearTimeout(b._t);
          b._t = setTimeout(() => { b.textContent = "انسخ"; b.classList.remove("ok"); }, 1800);
        };
        const fallback = () => {
          const t = document.createElement("textarea");
          t.value = v; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.top = "-100px";
          document.body.appendChild(t); t.select();
          let ok = false;
          try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
          document.body.removeChild(t);
          finish(ok);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(v).then(() => finish(true), fallback);
          setTimeout(() => { if (!settled) fallback(); }, 800);
        } else {
          fallback();
        }
      });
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
