# -*- coding: utf-8 -*-
from ..components.book_form import book_form


def body():
    return f'''<section class="wrap page book">
  <h1>احجز</h1>
  <p class="lead">اختار من الأزرار، والسعر هنأكده على واتساب. مفيش دفع على الموقع.</p>
  {book_form()}
  <div class="after">
    <h2>بعد الإرسال</h2>
    <ul class="why">
      <li><b>بنراجع</b><span>بنشوف الطلب الأول.</span></li>
      <li><b>بنكلمك</b><span>نأكد السعر والميعاد.</span></li>
      <li><b>التسليم</b><span>بنتفق على اليوم، والدفع معانا.</span></li>
    </ul>
  </div>
</section>
'''
