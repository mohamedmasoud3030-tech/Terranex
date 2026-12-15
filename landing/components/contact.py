# -*- coding: utf-8 -*-
from ..components.branch import branch_card
from ..config import ADDRESS, HOURS, MAP, PHONE_DISPLAY, WA_LINK
from ..ui import btn


def contact_list(with_delivery=False):
    delivery = ""
    if with_delivery:
        delivery = '<li><b>مواعيد التسليم</b><span>بنتفق عليها معاك وقت التأكيد</span></li>'
    return f'''  <ul class="contact">
    <li><b>عنوان المزرعة</b><span>{ADDRESS}</span><a href="{MAP}" rel="noopener">افتح الموقع على الخريطة</a></li>
    <li><b>واتساب</b><span>{PHONE_DISPLAY}</span><a href="{WA_LINK}" rel="noopener">ابعت رسالة على واتساب</a></li>
    <li><b>مواعيد التواصل</b><span>{HOURS}</span></li>{delivery}
  </ul>
'''


def contact_block():
    return f'''<section class="wrap sec" id="contact">
  <h2>تواصل</h2>
{contact_list()}{branch_card()}
  <div class="actions">{btn(WA_LINK, "كلمنا على واتساب", "main", ' rel="noopener"')}</div>
</section>
'''
