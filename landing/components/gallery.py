# -*- coding: utf-8 -*-
from ..config import PHOTO_GROUPS


def _items(items):
    rows = []
    for pid, alt, cap in items:
        rows.append(
            f'      <li><button type="button" class="gal-item" data-full="assets/gallery/{pid}-900.webp" data-cap="{cap}">'
            f'<img src="assets/gallery/{pid}-480.webp" srcset="assets/gallery/{pid}-480.webp 480w, assets/gallery/{pid}-900.webp 900w" '
            f'sizes="(min-width:760px) 22vw, 45vw" alt="{alt}" width="480" height="480" loading="lazy" decoding="async"></button>'
            f'<p class="cap">{cap}</p></li>'
        )
    return '<ul class="gal">\n' + "\n".join(rows) + '\n    </ul>\n'


def gallery():
    groups = []
    for title, desc, items in PHOTO_GROUPS:
        groups.append(
            f'  <div class="gset">\n    <h3>{title}</h3>\n    <p class="gdesc">{desc}</p>\n    '
            + _items(items) + '  </div>\n'
        )
    return f'''<section class="wrap sec" id="gallery">
  <h2>شفنا بعينك</h2>
  <p>كل صورة هنا من تصوير المزرعة نفسه: مفيش لقطة مولّدة ولا صورة ستوك. الصور مقسّمة على مجموعات، واضغط على أي صورة تكبر.</p>
{"".join(groups)}</section>
<dialog id="lb" aria-label="صورة كبيرة">
  <img alt="">
  <p class="cap"></p>
  <button class="lb-close" type="button">إغلاق</button>
</dialog>
'''


def mini_gallery():
    """صور مختصرة لصفحة «عن المزرعة»."""
    picks = [
        ("gh-a61", "قطيع أغنام بيأكل البرسيم", "القطيع وقت التغذية"),
        ("gh-a59", "عجول بتأكل عند الحوض", "عجول على الحوض"),
        ("gh-a02", "ميزان الوزن الأصفر", "ميزان الشركة"),
        ("gh-a43", "حملان في الحظيرة", "حملان في الحظيرة"),
    ]
    rows = "\n".join(
        f'    <li><button type="button" class="gal-item" data-full="assets/gallery/{p}-900.webp" data-cap="{c}">'
        f'<img src="assets/gallery/{p}-480.webp" alt="{a}" width="480" height="480" loading="lazy" decoding="async"></button></li>'
        for p, a, c in picks
    )
    return f'  <ul class="gal gal-mini">\n{rows}\n  </ul>\n'
