# Generates the 4 static pages. Run: python3 build.py
import urllib.parse
WA = "201010154221"  # 01010154221 — confirmed by Mohamed 2026-12-06.
ADDRESS = "حلق الجمل، مركز المحمودية، البحيرة"  # confirmed by Mohamed 2026-12-06
HOURS = "من ٩ الصبح لـ٩ بالليل"
MAP = "https://www.google.com/maps/search/?api=1&query=" + urllib.parse.quote("حلق الجمل مركز المحمودية البحيرة")
WA_TEXT = urllib.parse.quote("السلام عليكم، عايز أعرف أكتر عن TerraNex")
WA_BOOK_TEXT = urllib.parse.quote("السلام عليكم، عايز أحجز من TerraNex")
WA_LINK = f"https://wa.me/{WA}?text={WA_TEXT}"
WA_BOOK_LINK = f"https://wa.me/{WA}?text={WA_BOOK_TEXT}"
PAGES = [("index.html", "الرئيسية"), ("about.html", "عن المزرعة"), ("contact.html", "تواصل")]

def shell(file, title, desc, body, extra=""):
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
{extra}
</body>
</html>
'''

# Gallery: real farm footage only, no people, no signs with phone numbers, no repeats.
# Each entry: (asset id, alt text, caption). Order = strongest first.
GALLERY = [
    ("gh-a61", "قطيع أغنام بيأكل البرسيم على المعلف في أرض المزرعة", "قطيع الأغنام وقت التغذية"),
    ("gh-a28", "خروف من قطيع المزرعة واقف على أرضية المزرعة", "من قطيع المزرعة"),
    ("gh-a47", "عجول هولشتاين بتأكل القش على حوض العلف", "عجول على حوض العلف"),
    ("gh-a58", "عجول بتأكل القش تحت مظلة معدنية", "عجول التسمين تحت المظلة"),
    ("gh-a50", "لقطة قريبة لعجل بيتغذى على القش", "من عجول التسمين"),
    ("gh-a48", "عجل واقف في حوش المزرعة", "في حوش المزرعة"),
    ("gh-a26", "أغنام في ساحة المزرعة", "أغنام في ساحة المزرعة"),
    ("gh-a60", "ماعز جوه حظيرة المزرعة", "ماعز في الحظيرة"),
]

gallery_html = (
    '<section class="wrap sec" id="gallery">\n'
    '  <h2>شفنا بعينك</h2>\n'
    '  <p>كل صورة هنا من تصوير المزرعة نفسه، من غير أي لقطة مولّدة ولا صورة ستوك. اضغط على أي صورة تكبر.</p>\n'
    '  <ul class="gal">\n'
    + "".join(
        f'    <li><button type="button" class="gal-item" data-full="assets/gallery/{i}-1200.webp" data-cap="{cap}">'
        f'<img src="assets/gallery/{i}-480.webp" srcset="assets/gallery/{i}-480.webp 480w, assets/gallery/{i}-1200.webp 1200w" '
        f'sizes="(min-width:760px) 22vw, 45vw" alt="{alt}" width="480" height="480" loading="lazy" decoding="async"></button>'
        f'<p class="cap">{cap}</p></li>\n'
        for i, alt, cap in GALLERY
    )
    + '  </ul>\n</section>\n'
    '<dialog id="lb" aria-label="صورة كبيرة">\n'
    '  <img alt="">\n'
    '  <p class="cap"></p>\n'
    '  <button class="lb-close" type="button">إغلاق</button>\n'
    '</dialog>'
)

home = f'''<section class="wrap hero">
  <img class="logo" src="assets/logo.jpg" alt="شعار TerraNex" width="150" height="150">
  <h1>استثمار حيواني على أرض حقيقية</h1>
  <p class="lead">TerraNex شركة للاستثمار الحيواني والتنمية الزراعية، ومزرعتنا قايمة في مركز المحمودية بالبحيرة.</p>
  <p class="lead">بنربي الخرفان والعجول عندنا، من قطيع الأمهات للتسمين لحد التسليم، وكل صورة على الموقع من تصوير المزرعة نفسه.</p>
  <div class="actions">
    <a class="btn btn-main" href="{WA_LINK}" rel="noopener">كلمنا على واتساب</a>
    <a class="btn btn-line" href="#activity">اعرف أكتر</a>
  </div>
</section>

<section class="wrap tight">
  <ul class="trust">
    <li><b>أرض حقيقية</b><span>مزرعة قايمة في المحمودية، مش عرض على ورق.</span></li>
    <li><b>تصوير من المزرعة</b><span>كل صورة وفيديو هنا من كاميرا الشركة.</span></li>
    <li><b>إدارة بعينك</b><span>بتتكلم مع المالك مباشرة، والرد على واتساب.</span></li>
  </ul>
</section>

<section class="wrap sec" id="who">
  <div class="two">
    <div>
      <h2>مين TerraNex</h2>
      <p>TerraNex LLC شركة للاستثمار الحيواني والتنمية الزراعية. الشغل قايم على مزرعة حقيقية في حلق الجمل، مركز المحمودية بالبحيرة، والمقر الإداري في الإسكندرية.</p>
      <p>نشاطنا في الثروة الحيوانية: بنربي الخرفان والعجول عندنا، ونمشي الدورة كاملة من قطيع الأمهات للتسمين لحد التسليم. القطيع والأعلاف والحظائر كلها تحت إيدنا، وبنعرف مصدر كل حيوان بيطلع مننا.</p>
      <p>الصور والفيديوهات اللي بتنزل هنا من تصوير المزرعة نفسه: مفيش لقطات مولّدة ولا مشاهد من مكان تاني. اللي بتشوفه هو اللي موجود.</p>
    </div>
    <img class="photo" src="assets/farm-3.jpg" alt="عجول المزرعة عند حوض العلف" width="1400" height="1090" loading="lazy">
  </div>
</section>

<section class="wrap sec" id="activity">
  <h2>إزاي بنشتغل</h2>
  <ol class="steps">
    <li>
      <h3>أمهات</h3>
      <p>قطيع الأمهات هو أصل الإنتاج الثابت في المزرعة. منه بيطلع المولود اللي بيكمّل الدورة، وعليه بيتوقف حجم الشغل في كل موسم، عشان كده الرعاية والتغذية فيه أدق حاجة عندنا.</p>
    </li>
    <li>
      <h3>تسمين</h3>
      <p>المولود بيتنقل لمرحلة التسمين: أعلاف المزرعة، متابعة يومية، ووزن بيتقاس لحد ما يوصل للوزن المناسب. دي دورة الإنتاج اللي بتتكرر وتتجدد مع كل دفعة.</p>
    </li>
    <li>
      <h3>ذبح</h3>
      <p>بنذبح ونسلّم من عندنا. السعر والميعاد بيتأكدوا مع العميل على واتساب قبل أي حاجة، ومفيش دفع على الموقع.</p>
    </li>
    <li class="soon">
      <h3>جزارة <em>لاحقًا</em></h3>
      <p>مرحلة جاية في خطة الشركة: جزارة ومنتجات لحوم. لسه مش مفتوحة، وهنعلن عنها هنا أول ما تبدأ.</p>
    </li>
  </ol>
</section>

<section class="wrap sec">
  <h2>ليه الثروة الحيوانية</h2>
  <ul class="why">
    <li><b>أصل إنتاجي متجدد</b><span>القطيع بيكبر وينتج، مش أصل بيقف مكانه.</span></li>
    <li><b>سوق محلي دائم</b><span>الطلب على اللحوم مش مرتبط بموسم واحد في السنة.</span></li>
    <li><b>إنتاج بنشوفه</b><span>الشغل كله على الأرض: حيوان بيتسمّن ووزن بيتقاس.</span></li>
  </ul>
</section>

{gallery_html}

<section class="wrap sec" id="faq">
  <h2>أسئلة شائعة</h2>
  <div class="faq">
    <details><summary>إيه نشاط الشركة بالظبط؟</summary><p>TerraNex شركة للاستثمار الحيواني والتنمية الزراعية. نشاطها الأساسي تربية الخرفان والعجول في مزرعتها: قطيع أمهات، تسمين، وذبح وتسليم، وجزارة كمرحلة جاية.</p></details>
    <details><summary>فين المزرعة؟</summary><p>في حلق الجمل، مركز المحمودية، البحيرة. والمقر الإداري للشركة في الإسكندرية.</p></details>
    <details><summary>إزاي أتابع الشغل في المزرعة؟</summary><p>الصور هنا محدّثة من تصوير المزرعة نفسه، وأي جديد بينزل عليها الأول. ولو عايز تفاصيل أكتر، كلمنا على واتساب.</p></details>
    <details><summary>هل فيه زيارة للمزرعة؟</summary><p>الزيارات بمواعيد مسبقة. كلمنا على واتساب ونتفق على الميعاد المناسب.</p></details>
    <details><summary>إزاي أتواصل معاكم؟</summary><p>أسرع طريقة واتساب على 01010154221، والرد بيوصلك في أسرع وقت. العنوان والمواعيد في صفحة <a href="contact.html">تواصل</a>.</p></details>
    <details><summary>إيه الفرق بين الاستثمار والشراء؟</summary><p>الشراء إنك تحجز جزء من الحيوان للتسليم، وده اللي بتعمله من صفحة الحجز. الاستثمار مشاركة في نشاط الشركة وتفاصيله بتتقال على واتساب. أي أرقام أو نسب أو تفاصيل مالية مش بنكتبها على الموقع، كلمنا على واتساب.</p></details>
  </div>
</section>

<section class="wrap sec" id="contact">
  <h2>تواصل</h2>
  <ul class="contact">
    <li><b>العنوان</b><span>{ADDRESS}</span><a href="{MAP}" rel="noopener">افتح الموقع على الخريطة</a></li>
    <li><b>واتساب</b><span>01010154221</span><a href="{WA_LINK}" rel="noopener">ابعت رسالة على واتساب</a></li>
    <li><b>مواعيد التواصل</b><span>{HOURS}</span></li>
  </ul>
  <div class="actions"><a class="btn btn-main" href="{WA_LINK}" rel="noopener">كلمنا على واتساب</a></div>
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
  <h1>عن المزرعة</h1>
  <p class="lead">TerraNex LLC شركة للاستثمار الحيواني والتنمية الزراعية، ومقرها الإداري في الإسكندرية، والشغل كله على مزرعة في مركز المحمودية بالبحيرة.</p>
  <div class="two">
    <div>
      <h2>الأرض والنشاط</h2>
      <p>المزرعة في حلق الجمل، مركز المحمودية. فيها حظائر وحوش للأغنام والعجول، وحوض علف ومياه، والأعلاف بتتوزع يوميًا على القطيع.</p>
      <p>النشاط مبني على دورة كاملة: قطيع الأمهات، بعده التسمين، وبعده الذبح والتسليم. الجزارة مرحلة جاية في الخطة.</p>
    </div>
    <img class="photo" src="assets/farm-1.jpg" alt="خرفان وماعز في المزرعة" width="1200" height="900">
  </div>
  <div class="two">
    <img class="photo" src="assets/farm-3.jpg" alt="عجول المزرعة عند الحوض" width="1400" height="1090" loading="lazy">
    <div>
      <h2>إزاي بنشتغل</h2>
      <p>الشغل كله تحت إيدنا: الرعاية، الأعلاف، المتابعة اليومية، والوزن. مفيش حلقة وسيطة بين المزرعة والعميل.</p>
      <p>وأي حد بيتعامل معانا بيعرف مصدر الحيوان، وبيتابع الشغل بالصور والفيديو من المزرعة نفسها.</p>
    </div>
  </div>
  <div class="actions"><a class="btn btn-main" href="{WA_LINK}" rel="noopener">كلمنا على واتساب</a></div>
</section>

<section class="wrap sec">
  <h2>صور من المزرعة</h2>
  <p>المعرض كامل على <a href="index.html#gallery">الصفحة الرئيسية</a>.</p>
</section>'''

contact = f'''<section class="wrap page">
  <h1>تواصل</h1>
  <p>أسرع طريقة واتساب. لو محتاج تزور، الزيارات بمواعيد مسبقة.</p>
  <div class="actions"><a class="btn btn-main" href="{WA_LINK}" rel="noopener">واتساب</a><a class="btn btn-line" href="tel:+{WA}">اتصال</a></div>
  <ul class="contact">
    <li><b>العنوان</b><span>{ADDRESS}</span><a href="{MAP}" rel="noopener">افتح الموقع على الخريطة</a></li>
    <li><b>واتساب</b><span>01010154221</span></li>
    <li><b>مواعيد التواصل</b><span>{HOURS}</span></li>
    <li><b>مواعيد التسليم</b><span>بنتفق عليها معاك وقت التأكيد</span></li>
  </ul>
</section>'''

out = {
 "index.html": shell("index.html", "استثمار حيواني وتنمية زراعية", "TerraNex شركة للاستثمار الحيواني والتنمية الزراعية بمزرعة حقيقية في مركز المحمودية بالبحيرة.", home, '<script src="gallery.js" defer></script>'),
 "book.html": shell("book.html", "احجز", "نموذج حجز: ربع أو نصف أو كامل.", book),
 "about.html": shell("about.html", "عن المزرعة", "عن مزرعة TerraNex في مركز المحمودية بالبحيرة.", about),
 "contact.html": shell("contact.html", "تواصل", "تواصل مع TerraNex على واتساب.", contact),
}
for f, h in out.items():
    open(f, "w", encoding="utf-8").write(h)
print("ok", list(out))
