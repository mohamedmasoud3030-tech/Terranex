# -*- coding: utf-8 -*-
from ..ui import nav_links


def header(current):
    links = nav_links(current)
    return f'''<header class="head">
  <div class="head-in">
    <a class="brand" href="index.html"><img src="assets/logo-88.webp" alt="TerraNex" width="38" height="38" fetchpriority="high"><span class="brand-name">TerraNex</span></a>
    <nav class="nav" aria-label="القائمة">{links}</nav>
    <details class="menu"><summary aria-label="القائمة">القائمة</summary><nav aria-label="القائمة">{links}</nav></details>
    <a class="btn btn-main btn-sm" href="book.html">احجز</a>
  </div>
</header>
'''
