# -*- coding: utf-8 -*-
from ..config import STRIP


def gallery():
    """شريط صور من المزرعة، والصور بتتفتح كبيرة."""
    items = "".join(
        f'    <li><button type="button" class="gal-item" data-full="{full}" data-cap="{cap}">'
        f'<img src="{small}" alt="{alt}" width="560" height="560" loading="lazy" decoding="async"></button></li>'
        for small, full, alt, cap in STRIP
    )
    return f'''<section class="wrap sec" id="gallery">
  <h2>صور من المزرعة</h2>
  <ul class="gal">
{items}
  </ul>
</section>
<dialog id="lb" aria-label="صورة كبيرة">
  <img alt="">
  <p class="cap"></p>
  <button class="lb-close" type="button">إغلاق</button>
</dialog>
'''


def mini_gallery():
    """صور مختصرة لصفحة «عن المزرعة»."""
    picks = [
        ("gh-a59", "عجول بتأكل عند الحوض", "عجول على الحوض"),
        ("gh-a43", "حملان في الحظيرة", "حملان في الحظيرة"),
        ("gh-a02", "ميزان الوزن الأصفر", "ميزان الشركة"),
        ("gh-a26", "خروف في ساحة المزرعة", "أغنام في الساحة"),
    ]
    rows = "\n".join(
        f'    <li><button type="button" class="gal-item" data-full="assets/gallery/{p}-1100.webp" data-cap="{c}">'
        f'<img src="assets/gallery/{p}-560.webp" alt="{a}" width="560" height="560" loading="lazy" decoding="async"></button></li>'
        for p, a, c in picks
    )
    return f'  <ul class="gal gal-mini">\n{rows}\n  </ul>\n'
