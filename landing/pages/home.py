# -*- coding: utf-8 -*-
from ..components import faq as faq_mod
from ..components.contact import contact_block
from ..components.gallery import gallery
from ..components.hero import hero
from ..components.proof import proof
from ..components.showcase import activity


def body():
    return "".join([
        hero(),
        proof(),
        activity(),
        gallery(),
        faq_mod.faq(faq_mod.HOME),
        contact_block(),
    ])
