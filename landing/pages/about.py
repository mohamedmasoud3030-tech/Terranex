# -*- coding: utf-8 -*-
from ..components.gallery import mini_gallery
from ..config import ADDRESS, WA_LINK
from ..ui import btn


def body():
    return f'''<section class="wrap page">
  <h1>عن المزرعة</h1>
  <p class="lead">{ADDRESS}، والمقر الإداري في الإسكندرية.</p>
  <img class="photo" src="assets/farm-3.webp" alt="عجول المزرعة عند حوض العلف" width="900" height="700" loading="lazy" decoding="async">
  <ul class="why">
    <li><b>النشاط</b><span>قطيع أمهات، تسمين، وذبح وتسليم.</span></li>
    <li><b>المتابعة</b><span>وزن بيتقاس على ميزان الشركة.</span></li>
    <li><b>الصور</b><span>صور من مزرعتنا ومواشينا.</span></li>
  </ul>
  <h2 class="about-h2">صور من المزرعة</h2>
{mini_gallery()}  <div class="actions">{btn(WA_LINK, "كلمنا على واتساب", "line", ' rel="noopener"')}</div>
</section>
<dialog id="lb" aria-label="صورة كبيرة">
  <img alt="">
  <p class="cap"></p>
  <button class="lb-close" type="button">إغلاق</button>
</dialog>
'''
