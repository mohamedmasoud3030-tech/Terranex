# -*- coding: utf-8 -*-
from ..config import PRODUCTS


def products():
    """القطع: صورة، اسم، سطر واحد، وزرار «اطلب». مفيش أسعار على الموقع."""
    cards = "".join(
        f'''<article class="prod">
      <img src="{src}" alt="{alt}" width="560" height="700" loading="lazy" decoding="async">
      <h3>{name}</h3>
      <p>{desc}</p>
      <a class="btn btn-line btn-sm" href="book.html">اطلب</a>
    </article>'''
        for name, desc, src, alt in PRODUCTS
    )
    return f'''<section class="wrap sec" id="products">
  <h2>القطع</h2>
  <div class="prods">{cards}</div>
</section>
'''
