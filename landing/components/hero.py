# -*- coding: utf-8 -*-
from ..ui import btn


def hero():
    """الهيرو: شعار المجزر كبير فوق، والعنوان والزرار تحت."""
    return f'''<section class="hero hero-brand">
  <div class="hero-in">
    <img class="hero-logo" src="assets/butcher-logo.webp" alt="شعار مجزر TerraNex" width="256" height="285" fetchpriority="high" decoding="async">
    <div class="hero-text">
      <p class="eyebrow">من مزرعتنا في البحيرة</p>
      <h1>اللحمة البلدي على أصلها</h1>
      {btn("book.html", "احجز جزء", "main")}
    </div>
  </div>
</section>
'''
