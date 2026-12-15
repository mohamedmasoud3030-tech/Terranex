# -*- coding: utf-8 -*-
from ..config import WA_BOOK_LINK

PORTIONS = [("ربع", "ربع"), ("نصف", "نصف"), ("كامل", "كامل")]


def _field(name, label, err, kind="text", extra=""):
    return f'''    <div class="field">
      <label for="{name}">{label}</label>
      <input id="{name}" name="{name}"{extra} aria-describedby="e-{name}"{kind}>
      <p class="err" id="e-{name}" data-err="{name}" role="alert"></p>
    </div>'''


def book_form():
    picks = "".join(
        f'<label class="pick"><input type="radio" name="portion" value="{v}"><span>{t}</span></label>'
        for v, t in PORTIONS
    )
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
    <fieldset aria-describedby="e-portion">
      <legend>الجزء</legend>
      <div class="picks">{picks}</div>
      <p class="err" id="e-portion" data-err="portion" role="alert"></p>
    </fieldset>
    <div class="field">
      <label for="date">تاريخ التسليم</label>
      <input id="date" name="date" type="date" required aria-describedby="e-date">
      <p class="err" id="e-date" data-err="date" role="alert"></p>
    </div>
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
      <div><dt>الجزء</dt><dd data-sum="portion"></dd></div>
      <div><dt>التاريخ</dt><dd data-sum="date"></dd></div>
    </dl>
    <p>هنكلمك على رقمك نأكد السعر والتسليم.</p>
    <div class="actions"><a class="btn btn-line" href="{WA_BOOK_LINK}" rel="noopener">كلمنا على واتساب</a></div>
  </div>
'''
