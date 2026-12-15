# -*- coding: utf-8 -*-
from ..config import PROOF


def proof():
    """أرقام المزرعة كدليل. الأرقام كلها من مصدر مؤكد (شوف config.PROOF)."""
    items = "".join(
        f'<li><b>{num}</b><span>{label}</span></li>' for num, label in PROOF
    )
    return f'''<section class="wrap tight">
  <h2 class="proof-title">المزرعة بالأرقام</h2>
  <ul class="proof">{items}</ul>
</section>
'''
