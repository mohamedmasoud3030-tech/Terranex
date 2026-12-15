# -*- coding: utf-8 -*-
from ..config import WA_LINK
from ..ui import btn


def hero():
    return f'''<section class="wrap hero">
  <img class="logo" src="assets/logo-320.webp" alt="شعار TerraNex" width="120" height="120" fetchpriority="high">
  <h1>مزرعة أغنام وعجول في المحمودية</h1>
  <p class="lead">من مزرعتنا في البحيرة، من الأمهات للتسليم.</p>
  <div class="actions">
    {btn("book.html", "احجز جزء", "main")}
    {btn(WA_LINK, "واتساب", "line", ' rel="noopener"')}
  </div>
</section>
'''
