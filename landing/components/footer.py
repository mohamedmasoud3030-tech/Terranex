# -*- coding: utf-8 -*-
from ..config import ADDRESS, HOURS


def footer():
    return f'''<footer class="foot">
  <div class="wrap foot-in">
    <p class="foot-brand">TerraNex</p>
    <p class="addr">{ADDRESS} · {HOURS}</p>
  </div>
</footer>
'''
