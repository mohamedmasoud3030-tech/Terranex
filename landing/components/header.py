# -*- coding: utf-8 -*-
from ..ui import nav_links


def header(current):
    links = nav_links(current)
    return f'''<header class="wrap head">
  <a class="brand" href="index.html"><img src="assets/logo-88.webp" alt="TerraNex" width="44" height="44" fetchpriority="high"></a>
  <span class="brand-name">TerraNex</span>
  <nav class="nav" aria-label="القائمة">{links}</nav>
  <details class="menu"><summary aria-label="القائمة">القائمة</summary><nav aria-label="القائمة">{links}</nav></details>
</header>
'''
