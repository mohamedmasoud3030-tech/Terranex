# -*- coding: utf-8 -*-
"""الهيكل الخارجي لكل صفحة: الهيد، الهيدر، الفوتر، والسكربت."""


def shell(current, title, desc, body, with_gallery=False, body_class=""):
    from .config import SITE, OG_IMAGE
    from .components.header import header
    from .components.footer import footer
    from .components.sticky import sticky_cta

    sticky = "" if current == "book.html" else sticky_cta()
    page_url = SITE + "/" if current == "index.html" else f"{SITE}/{current[:-5]}"
    full_title = f"{title} | TerraNex"
    return f'''<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{full_title}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{page_url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="TerraNex">
<meta property="og:locale" content="ar_EG">
<meta property="og:title" content="{full_title}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{page_url}">
<meta property="og:image" content="{OG_IMAGE}">
<meta property="og:image:secure_url" content="{OG_IMAGE}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="شعار تيرانكس">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{full_title}">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="{OG_IMAGE}">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#0b0e0b">
<link rel="icon" type="image/png" href="assets/icon.png">
<link rel="preload" as="font" type="font/woff" href="assets/fonts/tajawal-regular.woff" crossorigin>
<link rel="stylesheet" href="styles.css">
</head>
<body class="{body_class}">
<a class="skip" href="#main">تخطي إلى المحتوى</a>
{header(current)}<main id="main">
{body}
</main>
{footer()}{sticky}
<script src="site.js" defer></script>
</body>
</html>
'''
