# -*- coding: utf-8 -*-
from ..config import ADDRESS, HOURS


def footer():
    return f'''<footer class="foot">
  <div class="wrap foot-in">
    <p class="foot-brand"><img class="foot-logo" src="assets/butcher-logo.webp" alt="" width="30" height="30" loading="lazy" decoding="async"><span>TerraNex</span></p>
    <p class="addr">{ADDRESS} · {HOURS}</p>
  </div>
</footer>
'''
