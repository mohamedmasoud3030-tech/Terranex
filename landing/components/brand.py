# -*- coding: utf-8 -*-
from ..config import ADDRESS


def brand_block():
    """بلوك البراند: سطرين عن المزرعة، من غير فقرات."""
    return f'''<section class="wrap sec brand-block" id="farm">
  <h2>المزرعة</h2>
  <p class="brand-line">{ADDRESS}.</p>
  <p class="brand-sub">قطيع أمهات وتسمين، وميزان بيعدي عليه كل حيوان.</p>
</section>
'''
