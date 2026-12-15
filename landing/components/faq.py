# -*- coding: utf-8 -*-
from ..config import PHONE_DISPLAY

# أسئلة قصيرة: سؤال وإجابة في سطر واحد.
HOME = [
    ("فين المزرعة؟", "حلق الجمل، مركز المحمودية، البحيرة."),
    ("إزاي أحجز؟", 'من صفحة <a href="book.html">الحجز</a>، وبنكلمك نأكد.'),
    ("في زيارة؟", "بمواعيد مسبقة على واتساب."),
    ("إزاي أتواصل؟", f"واتساب {PHONE_DISPLAY}."),
]

CONTACT = [
    ("في زيارة؟", "بمواعيد مسبقة على واتساب."),
    ("بتوصلوا فين؟", "التسليم من المزرعة في المحمودية."),
    ("إزاي أحجز؟", 'من صفحة <a href="book.html">الحجز</a>.'),
]


def faq(items, id="faq", title="أسئلة شائعة"):
    rows = "".join(f'<details><summary>{q}</summary><p>{a}</p></details>' for q, a in items)
    anchor = f' id="{id}"' if id else ""
    return f'''<section class="wrap sec"{anchor}>
  <h2>{title}</h2>
  <div class="faq">{rows}</div>
</section>
'''
