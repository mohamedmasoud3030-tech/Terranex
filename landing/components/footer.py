# -*- coding: utf-8 -*-
from ..components.branch import branch_foot
from ..config import ADDRESS


def footer():
    return f'''<footer class="wrap foot">
  <p class="foot-brand">TerraNex</p>
  <p class="addr">{ADDRESS}</p>
  <a class="foot-book" href="book.html">حجز الأجزاء</a>
{branch_foot()}</footer>
'''
