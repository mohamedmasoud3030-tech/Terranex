# -*- coding: utf-8 -*-
"""حبايب صغيرة بتتبني بيها الصفحات، عشان مفيش HTML متكرر في المكوّنات."""


def attrs(**kw):
    """صفات HTML: المفتاح بـ _ بيبقى -، والقيمة None أو False بتتشال."""
    out = []
    for k, v in kw.items():
        if v is None or v is False:
            continue
        k = k.rstrip("_").replace("_", "-")
        out.append(k if v is True else f'{k}="{v}"')
    return (" " + " ".join(out)) if out else ""


def section(inner, id=None, cls="sec"):
    return f'<section class="wrap {cls}"{attrs(id=id)}>\n{inner}\n</section>\n'


def btn(href, label, kind="main", extra=""):
    return f'<a class="btn btn-{kind}" href="{href}"{extra}>{label}</a>'


def nav_links(current):
    out = []
    for href, name in _nav():
        cur = ' aria-current="page"' if href == current else ""
        out.append(f'<a href="{href}"{cur}>{name}</a>')
    return "".join(out)


def _nav():
    from .config import NAV
    return NAV
