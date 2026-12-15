# -*- coding: utf-8 -*-
from ..config import LEAD, PHOTO_GROUPS


def _item(pid, alt, cap):
    return (
        f'      <li><button type="button" class="gal-item" data-full="assets/gallery/{pid}-1100.webp" data-cap="{cap}">'
        f'<img src="assets/gallery/{pid}-560.webp" srcset="assets/gallery/{pid}-560.webp 560w, assets/gallery/{pid}-1100.webp 1100w" '
        f'sizes="(min-width:760px) 30vw, 45vw" alt="{alt}" width="560" height="560" loading="lazy" decoding="async"></button>'
        f'<p class="cap">{cap}</p></li>'
    )


def _grid(items):
    return '<ul class="gal">\n' + "\n".join(_item(*i) for i in items) + '\n    </ul>\n'


def lead():
    """أقوى صورة: بتاخد عرض الصفحة في أول المعرض."""
    pid, alt, cap = LEAD
    return (
        f'  <figure class="gal-lead">'
        f'<button type="button" class="gal-item" data-full="assets/gallery/{pid}-1100.webp" data-cap="{cap}">'
        f'<img src="assets/gallery/{pid}-1100.webp" alt="{alt}" width="1100" height="1100" loading="lazy" decoding="async"></button>'
        f'<figcaption class="cap">{cap}</figcaption></figure>\n'
    )


def gallery():
    blocks = [lead()]
    for title, desc, items in PHOTO_GROUPS:
        if not items:  # قسم من غير صور مش بيظهر خالص
            continue
        blocks.append(
            f'  <div class="gset">\n    <h3>{title}</h3>\n    <p class="gdesc">{desc}</p>\n    '
            + _grid(items) + '  </div>\n'
        )
    return f'''<section class="wrap sec" id="gallery">
  <h2>شفنا بعينك</h2>
  <p>كل صورة هنا من تصوير المزرعة نفسه: مفيش لقطة مولّدة ولا صورة ستوك. الصور مقسّمة على أقسام، واضغط على أي صورة تكبر.</p>
{"".join(blocks)}</section>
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
        ("gh-a26", "خروفان في ساحة المزرعة", "أغنام في الساحة"),
    ]
    rows = "\n".join(
        f'    <li><button type="button" class="gal-item" data-full="assets/gallery/{p}-1100.webp" data-cap="{c}">'
        f'<img src="assets/gallery/{p}-560.webp" alt="{a}" width="560" height="560" loading="lazy" decoding="async"></button></li>'
        for p, a, c in picks
    )
    return f'  <ul class="gal gal-mini">\n{rows}\n  </ul>\n'
