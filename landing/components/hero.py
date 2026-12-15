# -*- coding: utf-8 -*-
from ..ui import btn


def hero():
    """الهيرو: صورة المزرعة كبيرة، عنوان قصير، وزرار واحد."""
    return f'''<section class="hero">
  <img class="hero-img" src="assets/farm-2.jpg" alt="صف من أغنام المزرعة على المعلف" width="793" height="1400" fetchpriority="high" decoding="async">
  <div class="hero-in">
    <p class="eyebrow">من مزرعتنا في البحيرة</p>
    <h1>اللحمة البلدي على أصلها</h1>
    {btn("book.html", "احجز جزء", "main")}
  </div>
</section>
'''
