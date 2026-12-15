# -*- coding: utf-8 -*-
from ..ui import btn


def hero():
    return f'''<section class="wrap hero">
  <h1>مزرعة أغنام وعجول في المحمودية</h1>
  <p class="lead">من مزرعتنا في البحيرة، من الأمهات للتسليم.</p>
  <div class="actions">
    {btn("book.html", "احجز جزء", "main")}
  </div>
</section>
'''
