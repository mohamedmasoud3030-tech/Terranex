# -*- coding: utf-8 -*-
"""بيبني صفحات اللاندينج الأربعة من مكوّنات مجلد landing/.

    python3 build.py

كل صفحة = هيدر + مكوّنات المحتوى + فوتر. النصوص والروابط في landing/config.py.
"""
from landing.layout import shell
from landing.pages import about, book, contact, home

PAGES = {
    "index.html": ("اللحمة البلدي على أصلها",
                   "TerraNex: لحمة بلدي من مزرعتنا في مركز المحمودية بالبحيرة، من الأمهات للتسليم.",
                   home.body, True),
    "book.html": ("احجز", "نموذج حجز: ربع أو نصف أو كامل.", book.body, False),
    "about.html": ("عن المزرعة", "عن مزرعة TerraNex في مركز المحمودية بالبحيرة.", about.body, True),
    "contact.html": ("تواصل", "تواصل مع TerraNex على واتساب.", contact.body, False),
}


def main():
    for filename, (title, desc, body, with_gallery) in PAGES.items():
        body_class = "over" if filename == "index.html" else ""
        html = shell(filename, title, desc, body(), with_gallery=with_gallery, body_class=body_class)
        with open(filename, "w", encoding="utf-8") as f:
            f.write(html)
    print("ok", list(PAGES))


if __name__ == "__main__":
    main()
