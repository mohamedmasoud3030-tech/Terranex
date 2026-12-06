# Generates the 4 static pages. Run: python3 build.py
import urllib.parse
WA = "201010154221"  # 01010154221 — confirmed by Mohamed 2026-12-06.
ADDRESS = "حلق الجمل، مركز المحمودية، البحيرة"  # confirmed by Mohamed 2026-12-06
WA_TEXT = urllib.parse.quote("السلام عليكم، عايز أعرف أكتر عن TerraNex")
WA_BOOK_TEXT = urllib.parse.quote("السلام عليكم، عايز أحجز من TerraNex")
WA_LINK = f"https://wa.me/{WA}?text={WA_TEXT}"
WA_BOOK_LINK = f"https://wa.me/{WA}?text={WA_BOOK_TEXT}"
PAGES = [("index.html", "الرئيسية"), ("about.html", "عن المزرعة"), ("contact.html", "تواصل")]

def shell(file, title, desc, body):
    cur = ' aria-current="page"'
    links = "".join(f'<a href="{f}"{cur if f == file else ""}>{n}</a>' for f, n in PAGES)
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
<body>
<a class="skip" href="#main">تخطي إلى المحتوى</a>
<header class="wrap head">
  <a class="brand" href="index.html"><img src="assets/logo.jpg" alt="TerraNex" width="44" height="44"><span>TerraNex</span></a>
  <nav class="nav" aria-label="القائمة">{links}</nav>
  <details class="menu"><summary aria-label="القائمة">القائمة</summary><nav aria-label="القائمة">{links}</nav></details>
</header>
<main id="main">
{body}
</main>
<footer class="wrap foot">TerraNex<span class="addr">{ADDRESS}</span><a class="book-link" href="book.html">حجز الأجزاء</a></footer>
<script src="site.js" defer></script>
</body>
</html>
'''

home = f'''<section class="wrap hero">
  <img class="logo" src="assets/logo.jpg" alt="شعار TerraNex" width="150" height="150">
  <h1>استثمار حيواني على أرض حقيقية</h1>
  <p>TerraNex شركة للاستثمار الحيواني والتنمية الزراعية، بمزرعة في مركز المحمودية بالبحيرة.</p>
  <div class="actions">
    <a class="btn btn-main" href="{WA_LINK}" rel="noopener">كلمنا على واتساب</a>
  </div>
</section>
<section class="wrap sec">
  <h2>مين TerraNex</h2>
  <p>بنشتغل في الثروة الحيوانية على مزرعتنا في مركز المحمودية بالبحيرة: بنربي الخرفان والعجول عندنا، من الأمهات والتسمين لحد التسليم.</p>
  <p>كل الصور والفيديوهات اللي بننشرها من تصوير المزرعة نفسه، مفيش لقطات مولّدة ولا مشاهد من مكان تاني.</p>
</section>
<section class="wrap sec">
  <img class="photo" src="assets/farm-3.jpg" alt="عجول المزرعة عند الحوض" width="1400" height="1090" loading="lazy">
</section>
<section class="wrap sec">
  <h2>نشاطنا</h2>
  <ul class="reasons four">
    <li>أمهات<span>قطيع الأمهات أساس الشغل، ومنه بيطلع اللي بعده.</span></li>
    <li>تسمين<span>بنسمّن العجول والخرفان على أعلاف المزرعة لحد الوزن المناسب.</span></li>
    <li>ذبح<span>بنذبح ونسلّم الطلبات من عندنا.</span></li>
    <li>جزارة<span>مرحلة جاية: جزارة ومنتجات لحوم.</span></li>
  </ul>
</section>
<section class="wrap sec">
  <img class="photo photo-portrait" src="assets/farm-2.jpg" alt="أغنام المزرعة وقت التغذية" width="793" height="1400" loading="lazy">
</section>
<section class="wrap sec">
  <h2>الاستثمار</h2>
  <p>لو مهتم بالاستثمار في TerraNex، كلمنا على واتساب ونتكلم في التفاصيل مباشرة.</p>
  <div class="actions"><a class="btn btn-main" href="{WA_LINK}" rel="noopener">واتساب</a></div>
</section>'''

book = f'''<section class="wrap page book">
  <h1>احجز</h1>
  <p>اختار الجزء والتاريخ. السعر هنأكده معاك على واتساب، ومفيش دفع على الموقع.</p>
  <div id="channel" class="notice" hidden role="status"></div>
  <form id="book" class="form" novalidate>
    <div class="field"><label for="name">الاسم</label><input id="name" name="name" autocomplete="name" required><p class="err" data-err="name"></p></div>
    <div class="field"><label for="phone">رقم الموبايل</label><input id="phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="01012345678" required><p class="err" data-err="phone"></p></div>
    <fieldset><legend>الجزء</legend>
      <div class="picks">
        <label class="pick"><input type="radio" name="portion" value="ربع"><span>ربع</span></label>
        <label class="pick"><input type="radio" name="portion" value="نصف"><span>نصف</span></label>
        <label class="pick"><input type="radio" name="portion" value="كامل"><span>كامل</span></label>
      </div><p class="err" data-err="portion"></p>
    </fieldset>
    <div class="field"><label for="date">تاريخ التسليم</label><input id="date" name="date" type="date" required><p class="err" data-err="date"></p></div>
    <div class="field"><label for="note">ملاحظة (اختياري)</label><textarea id="note" name="note" maxlength="300"></textarea></div>
    <div class="hp" aria-hidden="true"><label>لا تملأ هذا الحقل<input name="website" tabindex="-1" autocomplete="off"></label></div>
    <p class="err" data-err="form"></p>
    <button class="btn btn-main" type="submit">ابعت الحجز</button>
    <noscript><p class="hint">الموقع محتاج جافاسكربت للإرسال. كلمنا على <a href="{WA_BOOK_LINK}">واتساب</a>.</p></noscript>
  </form>
  <div id="done" class="done" hidden>
    <h2>وصلنا طلبك</h2>
    <p>هنكلمك على رقمك نأكد السعر والتسليم.</p>
    <div class="actions"><a class="btn btn-line" href="{WA_BOOK_LINK}" rel="noopener">واتساب</a></div>
  </div>
</section>'''

about = f'''<section class="wrap page">
  <div class="two">
    <div>
      <h1>عن المزرعة</h1>
      <p>TerraNex شركة للاستثمار الحيواني والتنمية الزراعية. بنربي الخرفان والعجول في مزرعتنا.</p>
      <p>الحجز بيتم بالجزء: ربع أو نصف أو كامل، وبنسلمك طلبك بنفسنا.</p>
    </div>
    <img class="photo" src="assets/farm-1.jpg" alt="خرفان وماعز في المزرعة" width="1200" height="900">
  </div>
  <div class="actions"><a class="btn btn-main" href="{WA_LINK}" rel="noopener">كلمنا على واتساب</a></div>
</section>'''

contact = f'''<section class="wrap page">
  <h1>تواصل</h1>
  <p>أسرع طريقة واتساب.</p>
  <div class="actions"><a class="btn btn-main" href="{WA_LINK}" rel="noopener">واتساب</a><a class="btn btn-line" href="tel:+{WA}">اتصال</a></div>
  <ul class="info">
    <li><b>العنوان</b>{ADDRESS}</li>
    <li><b>مواعيد التسليم</b>بنتفق عليها معاك وقت التأكيد</li>
  </ul>
</section>'''

out = {
 "index.html": shell("index.html", "استثمار حيواني وتنمية زراعية", "TerraNex شركة للاستثمار الحيواني والتنمية الزراعية بمزرعة حقيقية في البحيرة.", home),
 "book.html": shell("book.html", "احجز", "نموذج حجز: ربع أو نصف أو كامل.", book),
 "about.html": shell("about.html", "عن المزرعة", "عن مزرعة TerraNex.", about),
 "contact.html": shell("contact.html", "تواصل", "تواصل مع TerraNex على واتساب.", contact),
}
for f, h in out.items():
    open(f, "w", encoding="utf-8").write(h)
print("ok", list(out))
