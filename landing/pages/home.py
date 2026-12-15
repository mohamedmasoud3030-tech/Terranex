# -*- coding: utf-8 -*-
from ..components import faq as faq_mod
from ..components.contact import contact_block
from ..components.gallery import gallery
from ..components.hero import hero
from ..components.proof import proof
from ..components.showcase import activity, who, why
from ..components.voices import voices


def body():
    return "".join([
        hero(),
        proof(),
        who(),
        activity(),
        why(),
        gallery(),
        voices(),
        faq_mod.faq(faq_mod.HOME),
        contact_block(),
    ])
