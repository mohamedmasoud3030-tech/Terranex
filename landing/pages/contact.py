# -*- coding: utf-8 -*-
from ..components import faq as faq_mod
from ..components.branch import branch_card
from ..components.contact import contact_list
from ..config import TEL_LINK, WA_LINK
from ..ui import btn


def body():
    return f'''<section class="wrap page">
  <h1>تواصل</h1>
  <p class="lead">أسرع طريقة واتساب. ولو محتاج تزور المزرعة، الزيارات بمواعيد مسبقة.</p>
  <div class="actions">{btn(WA_LINK, "واتساب", "main", ' rel="noopener"')}{btn(TEL_LINK, "اتصال", "line")}</div>
{contact_list(with_delivery=True)}{branch_card()}</section>
{faq_mod.faq(faq_mod.CONTACT, id=None, title="أسئلة سريعة قبل التواصل")}
'''
