# -*- coding: utf-8 -*-
"""الهيكل الخارجي لكل صفحة: الهيد، الهيدر، الفوتر، والسكربت."""


def shell(current, title, desc, body, with_gallery=False, body_class=""):
    from .components.header import header
    from .components.footer import footer
    from .components.sticky import sticky_cta

    sticky = "" if current == "book.html" else sticky_cta()
    return f'''<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | TerraNex</title>
<meta name="description" content="{desc}">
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
