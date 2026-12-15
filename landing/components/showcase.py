# -*- coding: utf-8 -*-
from ..config import WA_LINK
from ..ui import btn


def activity():
    return f'''<section class="wrap sec" id="activity">
  <h2>إزاي بنشتغل</h2>
  <ol class="steps">
    <li><h3>أمهات</h3><p>القطيع اللي بيكمّل الدورة.</p></li>
    <li><h3>تسمين</h3><p>أعلاف المزرعة ووزن بيتقاس.</p></li>
    <li><h3>ذبح</h3><p>بنذبح ونسلّم من عندنا.</p></li>
    <li class="soon"><h3>جزارة <em>لاحقًا</em></h3><p>لسه مش مفتوحة.</p></li>
  </ol>
  <div class="actions">{btn(WA_LINK, "اسأل على واتساب", "line", ' rel="noopener"')}</div>
</section>
'''
