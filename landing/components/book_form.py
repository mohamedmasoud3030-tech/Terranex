# -*- coding: utf-8 -*-
"""فورم الحجز: أزرار اختيار جاهزة بدل الكتابة، وكل خانة ليها رسالة خطأ تحتها."""
from ..config import (CUT_TYPES, CUTTING_STYLES, FULFILLMENTS, ORDER_TYPES, PAY_METHODS, TIME_WINDOWS,
                       WA, WA_BOOK_LINK, WA_PAY_LINK)

PORTIONS = ["ربع", "نصف", "كامل", "بالكيلو"]


def _picks(name, options, legend, hint="", cols=3, extra=""):
    """مجموعة أزرار (راديو) بشكل واحد لكل الاختيارات."""
    items = "".join(
        f'<label class="pick"><input type="radio" name="{name}" value="{v}"><span>{v}</span></label>'
        for v in options
    )
    hint_html = f'<p class="hint">{hint}</p>' if hint else ""
    return f'''    <fieldset class="pick-set" data-set="{name}" aria-describedby="e-{name}"{extra}>
      <legend>{legend}</legend>
      <div class="picks picks-{cols}">{items}</div>
      {hint_html}
      <p class="err" id="e-{name}" data-err="{name}" role="alert"></p>
    </fieldset>'''



def pay_block():
    """بلوك الدفع: الطريقتين، الرقم بزرار نسخ، وخطوة إرسال صورة التحويل على واتساب."""
    rows = "".join(
        f'<li><span class="pay-name">{name}</span>'
        f'<span class="pay-num" dir="ltr">{num}</span>'
        f'<button type="button" class="pay-copy" data-copy="{num}" aria-label="انسخ رقم {name}">انسخ</button></li>'
        for name, num in PAY_METHODS
    )
    return f'''    <div class="pay">
      <h3>الدفع</h3>
      <p class="pay-lead">بعد ما نأكد السعر على واتساب، حوّل المبلغ على أي طريقة من دول:</p>
      <ul class="pay-list">{rows}</ul>
      <p class="pay-note">بعد التحويل ابعت صورة التحويل على واتساب على نفس الرقم. الحجز بيتأكد لما التحويل يوصل.</p>
      <a class="btn btn-main pay-wa" href="{WA_PAY_LINK}" data-base="https://wa.me/{WA}" rel="noopener">ابعت صورة التحويل على واتساب</a>
    </div>
'''


def book_form():
    windows = _picks("preferred_time", [w for w, _ in TIME_WINDOWS], "الميعاد المفضل", "اختياري، من ٨ الصبح لـ٨ بالليل", cols=3)
    # الميعاد بيتبعت كساعة (HH:MM)، والقيمة الحقيقية بتتحط في value
    for label, value in TIME_WINDOWS:
        windows = windows.replace(f'value="{label}"', f'value="{value}" data-label="{label}"', 1)

    return f'''<div id="channel" class="notice" hidden role="status"></div>
  <form id="book" class="form" novalidate>
    <div class="field">
      <label for="name">الاسم</label>
      <input id="name" name="name" autocomplete="name" required aria-describedby="e-name">
      <p class="err" id="e-name" data-err="name" role="alert"></p>
    </div>
    <div class="field">
      <label for="phone">رقم الموبايل</label>
      <input id="phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="01012345678" required aria-describedby="e-phone">
      <p class="err" id="e-phone" data-err="phone" role="alert"></p>
    </div>
{_picks("order_type", ORDER_TYPES, "نوع الطلب", cols=2)}
{_picks("portion", PORTIONS, "الكمية", "اختار ربع أو نص أو كامل، أو بالكيلو وتكتب الوزن", cols=2)}
    <div class="field" id="kilo" hidden>
      <label for="quantity_kg">الكمية بالكيلو</label>
      <input id="quantity_kg" name="quantity_kg" type="number" inputmode="decimal" min="0.5" max="500" step="0.5" placeholder="مثال 5" aria-describedby="e-quantity_kg">
      <p class="err" id="e-quantity_kg" data-err="quantity_kg" role="alert"></p>
    </div>
{_picks("cut_type", CUT_TYPES, "نوع القطعة", cols=3)}
{_picks("cutting_style", CUTTING_STYLES, "طريقة التقطيع", cols=3)}
{_picks("fulfillment", FULFILLMENTS, "استلام ولا توصيل")}
    <div class="field">
      <label for="date">تاريخ التسليم</label>
      <input id="date" name="date" type="date" required aria-describedby="e-date">
      <p class="err" id="e-date" data-err="date" role="alert"></p>
    </div>
{windows}
    <div class="field">
      <label for="note">ملاحظة (اختياري)</label>
      <textarea id="note" name="note" maxlength="300" aria-describedby="e-note"></textarea>
      <p class="err" id="e-note" data-err="note" role="alert"></p>
    </div>
    <div class="hp" aria-hidden="true"><label>لا تملأ هذا الحقل<input name="website" tabindex="-1" autocomplete="off"></label></div>
    <p class="err err-form" data-err="form" role="alert"></p>
    <button class="btn btn-main" type="submit">
      <span class="btn-label">ابعت الحجز</span>
      <span class="spin" aria-hidden="true"></span>
    </button>
    <noscript><p class="hint">الموقع محتاج جافاسكربت للإرسال. كلمنا على <a href="{WA_BOOK_LINK}">واتساب</a>.</p></noscript>
  </form>
  <div id="done" class="done" hidden tabindex="-1">
    <p class="done-tick" aria-hidden="true">✓</p>
    <h2>وصلنا طلبك</h2>
    <dl class="done-sum">
      <div><dt>الاسم</dt><dd data-sum="name"></dd></div>
      <div><dt>نوع الطلب</dt><dd data-sum="order_type"></dd></div>
      <div><dt>القطعة</dt><dd data-sum="cut"></dd></div>
      <div><dt>الكمية</dt><dd data-sum="quantity"></dd></div>
      <div><dt>استلام</dt><dd data-sum="fulfillment"></dd></div>
      <div><dt>التاريخ</dt><dd data-sum="date"></dd></div>
    </dl>
    <p>هنكلمك على رقمك نأكد السعر والتسليم.</p>
{pay_block()}
  </div>
'''
