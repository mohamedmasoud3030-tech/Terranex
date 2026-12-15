# -*- coding: utf-8 -*-
from ..config import WA_LINK
from ..ui import btn


def hero():
    return f'''<section class="wrap hero">
  <img class="logo" src="assets/logo-320.webp" alt="شعار TerraNex" width="120" height="120" fetchpriority="high">
  <h1>مزرعة أغنام وعجول في المحمودية بالبحيرة</h1>
  <p class="lead">TerraNex LLC شركة للاستثمار الحيواني والتنمية الزراعية، ومزرعتنا قايمة في مركز المحمودية بالبحيرة.</p>
  <p class="lead">بنربي الخرفان والعجول عندنا، من قطيع الأمهات للتسمين لحد التسليم، وكل صورة على الموقع من تصوير المزرعة نفسه.</p>
  <div class="actions">
    {btn(WA_LINK, "كلمنا على واتساب", "main", ' rel="noopener"')}
    {btn("#activity", "اعرف أكتر", "line")}
  </div>
</section>
'''
