# -*- coding: utf-8 -*-
from ..components.branch import branch_foot
from ..config import ADDRESS, HOURS


def footer():
    return f'''<footer class="foot">
  <div class="wrap foot-in">
    <p class="foot-brand">TerraNex</p>
    <p class="addr">{ADDRESS} · {HOURS}</p>
    <a class="foot-book" href="book.html">احجز جزء</a>
{branch_foot()}  </div>
</footer>
'''
