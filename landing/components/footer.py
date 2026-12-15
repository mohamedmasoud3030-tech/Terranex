# -*- coding: utf-8 -*-
from ..config import ADDRESS


def footer():
    return f'''<footer class="wrap foot">
  <p class="foot-brand">TerraNex</p>
  <p class="addr">{ADDRESS}</p>
  <a class="foot-book" href="book.html">حجز الأجزاء</a>
</footer>
'''
