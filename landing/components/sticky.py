# -*- coding: utf-8 -*-
from ..config import WA_BOOK_LINK


def sticky_cta():
    """زرار الحجز الثابت تحت — بيظهر على الموبايل بس، ومش بيظهر في صفحة الحجز."""
    return f'''<div class="sticky-cta">
  <a class="btn btn-main" href="book.html">احجز جزء</a>
  <a class="btn btn-wa" href="{WA_BOOK_LINK}" rel="noopener" aria-label="واتساب">واتساب</a>
</div>
'''
