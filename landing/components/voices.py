# -*- coding: utf-8 -*-
from ..config import VOICES


def voices():
    """آراء عملاء حقيقية بس. لو مفيش رأي مسجّل، القسم مش بيظهر خالص."""
    if not VOICES:
        return ""
    cards = "".join(
        f'<figure class="voice"><blockquote>{quote}</blockquote><figcaption>{who}</figcaption></figure>'
        for quote, who in VOICES
    )
    return f'''<section class="wrap sec" id="voices">
  <h2>كلام عملاء</h2>
  <div class="voices">{cards}</div>
</section>
'''
