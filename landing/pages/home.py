# -*- coding: utf-8 -*-
from ..components import faq as faq_mod
from ..components.brand import brand_block
from ..components.collections import collections
from ..components.contact import contact_block
from ..components.gallery import gallery
from ..components.hero import hero
from ..components.products import products
from ..components.statement import statement


def body():
    return "".join([
        hero(),
        statement(),
        collections(),
        products(),
        brand_block(),
        gallery(),
        faq_mod.faq(faq_mod.HOME),
        contact_block(),
    ])
