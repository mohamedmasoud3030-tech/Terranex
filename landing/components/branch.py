# -*- coding: utf-8 -*-
"""فرع الجزارة: شعار صغير + العنوان + التليفونين."""
from ..config import BRANCH_ADDRESS, BRANCH_LOGO, BRANCH_NAME, BRANCH_PHONES


def _phones():
    return "".join(
        f'<span class="tel-item"><span class="tel-label">{label}</span> <a href="tel:{tel}">{show}</a></span>'
        for show, tel, label in BRANCH_PHONES
    )


def branch_card():
    """بلوك الفرع في قسم التواصل: الشعار جنب العنوان والتليفونين."""
    return f'''  <div class="branch">
    <img class="branch-logo" src="{BRANCH_LOGO}" alt="شعار {BRANCH_NAME}" width="84" height="94" loading="lazy" decoding="async">
    <div class="branch-body">
      <p class="branch-name">فرعنا: {BRANCH_NAME}</p>
      <p class="branch-addr">{BRANCH_ADDRESS}</p>
      <p class="branch-tel">{_phones()}</p>
    </div>
  </div>
'''


def branch_foot():
    """سطر الفرع في الفوتر: شعار أصغر ونفس العنوان والتليفونين."""
    return f'''  <div class="foot-branch">
    <img class="foot-logo" src="{BRANCH_LOGO}" alt="شعار {BRANCH_NAME}" width="48" height="54" loading="lazy" decoding="async">
    <p class="foot-branch-line">فرعنا: {BRANCH_NAME} — {BRANCH_ADDRESS}</p>
    <p class="foot-branch-tel">{_phones()}</p>
  </div>
'''
