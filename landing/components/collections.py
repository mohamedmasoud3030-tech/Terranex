# -*- coding: utf-8 -*-
from ..config import COLLECTIONS


def collections():
    """المجموعات: كروت كبيرة، الصورة هي البطل والاسم بس."""
    cards = "".join(
        f'<a class="coll{" coll-logo" if logo else ""}" href="book.html">'
        f'<img src="{src}" alt="{alt}" width="560" height="747" loading="lazy" decoding="async">'
        f'<span>{name}</span></a>'
        for name, src, alt, logo in COLLECTIONS
    )
    return f'''<section class="wrap sec" id="collections">
  <h2>المجموعات</h2>
  <div class="colls">{cards}</div>
</section>
'''
