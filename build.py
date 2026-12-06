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

NAV = [
    ("index.html", "الرئيسية"),
    ("index.html#activity", "نشاطنا"),
    ("index.html#gallery", "الصور"),
    ("index.html#faq", "أسئلة شائعة"),
    ("contact.html", "تواصل"),
]

def shell(file, title, desc, body, extra=""):
    cur = ' aria-current="page"'
    links = "".join(f'<a href="{h}"{cur if h == file else ""}>{n}</a>' for h, n in NAV)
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

# Real farm footage only: no faces or hands, no signs with phone numbers,
# no slaughter shots, no repeats. Each asset appears in exactly one group.
GROUPS = [
    ("القطيع والمرعى",
     "القطيع في أرض المزرعة المفتوحة، والبرسيم بيتوزع في المعالف. الأرض والشغل عليها طول السنة.",
     [("gh-a61", "قطيع أغنام بيأكل البرسيم على المعلف في أرض المزرعة", "القطيع وقت التغذية"),
      ("gh-a39", "خروفان واقفين على مقطورة حمراء والمزرعة خلفهم", "من ساحة المزرعة"),
      ("gh-a06", "خروف وماعز في الهوا الطلق جنب سياج", "في الهوا الطلق")]),
    ("الأغنام",
     "خرفان المزرعة، من الكبش الواقف لوحده للقطيع اللي في الساحة.",
     [("gh-a28", "خروف من قطيع المزرعة واقف على أرضية المزرعة", "من قطيع المزرعة"),
      ("gh-a18", "خروف كامل الجسم واقف على أرضية خرسانية", "خروف من القطيع"),
      ("gh-a26", "خروفان واقفان في ساحة المزرعة", "أغنام في الساحة")]),
    ("العجول",
     "عجول هولشتاين سوداء وبيضاء، من المنظر الواسع على الحوض للقطة القريبة وقت الأكل.",
     [("gh-a59", "منظر واسع لعجول بتأكل عند الحوض الخرساني", "عجول على الحوض"),
      ("gh-a48", "عجل صغير واقف جنب الحوض", "عجل من الدفعة"),
      ("gh-a51", "لقطة قريبة لعجل بيمضغ القش", "قريب من العجل")]),
    ("التسمين",
     "مرحلة التسمين: أعلاف المزرعة ومتابعة يومية لحد الوزن المناسب للتسليم.",
     [("gh-a58", "عجول بتأكل القش تحت سقف معدني", "عجول التسمين تحت المظلة"),
      ("gh-a52", "الحوض من أعلى وعجول بتأكل على الجانبين", "الحوض من فوق"),
      ("gh-a50", "رؤوس عجول مزدحمة على القش عند الحوض", "وقت العليقة")]),
    ("التغذية والحوض",
     "العليقة بتتوزع على المعالف والأحواض، والمية في حوض مستقل.",
     [("gh-a17", "أغنام بتأكل من معلف خشبي جوه الحظيرة", "على المعلف"),
      ("gh-a46", "بقرة بتشرب من حوض مياه خرساني", "حوض المية"),
      ("gh-a57", "عجول في أحواض خرسانية بتأكل القش", "أحواض التغذية")]),
    ("الحظيرة",
     "الحظائر اللي بيتجمع فيها القطيع: مظللة، وأرضيتها جافة، وفيها أحواض صغيرة.",
     [("gh-a60", "ماعز جوه حظيرة بسياج سلك تحت سقف من القش", "ماعز في الحظيرة"),
      ("gh-a43", "مجموعة حملان في حظيرة", "حملان في الحظيرة"),
      ("gh-a24", "ماعز أسود وأبيض واقف على أرضية المزرعة", "من الماعز")]),
    ("الميزان",
     "ميزان الوزن الأصفر بشعار TERRANEX LLC، وهو اللي بيستخدم في وزن الحيوانات.",
     [("gh-a02", "قفص ميزان الوزن الأصفر بشعار TERRANEX LLC", "ميزان الشركة"),
      ("gh-a35", "خروف بني وأبيض عند الميزان الأصفر", "على الميزان")]),
]

def gallery_ul(items):
    return (
        '<ul class="gal">\n'
        + "".join(
            f'      <li><button type="button" class="gal-item" data-full="assets/gallery/{i}-1200.webp" data-cap="{cap}">'
            f'<img src="assets/gallery/{i}-480.webp" srcset="assets/gallery/{i}-480.webp 480w, assets/gallery/{i}-1200.webp 1200w" '
            f'sizes="(min-width:760px) 22vw, 45vw" alt="{alt}" width="480" height="480" loading="lazy" decoding="async"></button>'
            f'<p class="cap">{cap}</p></li>\n'
            for i, alt, cap in items
        )
        + '    </ul>\n'
    )

gallery_html = (
    '<section class="wrap sec" id="gallery">\n'
    '  <h2>شفنا بعينك</h2>\n'
    '  <p>كل صورة هنا من تصوير المزرعة نفسه: مفيش لقطة مولّدة ولا صورة ستوك. الصور مقسّمة على مجموعات، واضغط على أي صورة تكبر.</p>\n'
    + "".join(
        f'  <div class="gset">\n    <h3>{title}</h3>\n    <p class="gdesc">{desc}</p>\n'
        + gallery_ul(items)
        + '  </div>\n'
        for title, desc, items in GROUPS
    )
    + '</section>\n'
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
      <p><a class="inline" href="about.html">اقرأ أكتر عن المزرعة</a></p>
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
  <ol class="steps three">
    <li><h3>اختار الجزء</h3><p>ربع أو نصف أو كامل، وحدد تاريخ التسليم اللي يناسبك.</p></li>
    <li><h3>ابعت الطلب</h3><p>اكتب اسمك ورقمك، وبعدها الطلب بيوصلنا على طول.</p></li>
    <li><h3>نكلمك نأكد</h3><p>بنكلمك على رقمك نأكد السعر والتسليم قبل أي حاجة.</p></li>
  </ol>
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
  <div class="after">
    <h2>إيه اللي بيحصل بعد الإرسال</h2>
    <ul class="why">
      <li><b>بنراجع الطلب</b><span>الاسم والرقم والجزء والتاريخ بيوصلونا، وبنراجعهم قبل أي كلام.</span></li>
      <li><b>بنكلمك</b><span>بنكلمك على رقمك نأكد السعر والميعاد، ولو فيه حاجة مش واضحة بنسأل.</span></li>
      <li><b>بنحدد التسليم</b><span>بعد ما نتفق، بنحدد يوم التسليم، والدفع بيتم معانا مباشرة مش على الموقع.</span></li>
    </ul>
  </div>
</section>'''

about = f'''<section class="wrap page">
  <h1>عن المزرعة</h1>
  <p class="lead">TerraNex LLC شركة للاستثمار الحيواني والتنمية الزراعية، ومقرها الإداري في الإسكندرية، والشغل كله على مزرعة في مركز المحمودية بالبحيرة.</p>
  <div class="two">
    <div>
      <h2>الأرض والموقع</h2>
      <p>المزرعة في حلق الجمل، مركز المحمودية بالبحيرة. فيها حظائر وحوش للأغنام والعجول، ومعالف وأحواض علف ومياه، والأعلاف بتتوزع يوميًا على القطيع.</p>
      <p>الأرض والشغل عليها تحت إيد الشركة، وده اللي بيخلي مصدر كل حيوان معروف، والصور اللي بتنزل على الموقع من التصوير اللي بيتم هناك.</p>
    </div>
    <img class="photo" src="assets/farm-1.jpg" alt="خرفان وماعز في المزرعة" width="1200" height="900">
  </div>
  <div class="two">
    <img class="photo" src="assets/farm-3.jpg" alt="عجول المزرعة عند الحوض" width="1400" height="1090" loading="lazy">
    <div>
      <h2>النشاط بالتفصيل</h2>
      <p>الشغل في الثروة الحيوانية: قطيع أمهات بيمد المزرعة بالمولود، ومرحلة تسمين على أعلاف المزرعة لحد الوزن المناسب، وبعدها ذبح وتسليم للعميل.</p>
      <p>الجزارة مرحلة جاية في الخطة، ولسه مش مفتوحة. ولحد ما تبدأ، الشغل مركّز على تربية الحيوان وتسمينه وتجهيزه للتسليم.</p>
    </div>
  </div>
  <h2>المراحل الأربعة</h2>
  <ol class="steps">
    <li><h3>أمهات</h3><p>قطيع الأمهات أصل الإنتاج الثابت: منه بيطلع المولود اللي بيكمّل الدورة، والرعاية فيه أدق حاجة في المزرعة.</p></li>
    <li><h3>تسمين</h3><p>المولود بيتنقل للتسمين: أعلاف المزرعة ومتابعة يومية ووزن بيتقاس لحد الوزن المناسب.</p></li>
    <li><h3>ذبح</h3><p>بنذبح ونسلّم من عندنا بعد ما السعر والميعاد يتأكدوا مع العميل على واتساب.</p></li>
    <li class="soon"><h3>جزارة <em>لاحقًا</em></h3><p>مرحلة جاية: جزارة ومنتجات لحوم. لسه مش مفتوحة وهنعلن عنها أول ما تبدأ.</p></li>
  </ol>
  <h2>إزاي بنتابع</h2>
  <ul class="why">
    <li><b>متابعة يومية</b><span>الأعلاف والمياه والقطيع بيتتابعوا كل يوم على الأرض.</span></li>
    <li><b>وزن بيتقاس</b><span>الحيوان بيعدي على ميزان الشركة، والوزن هو المرجع في التسليم.</span></li>
    <li><b>تصوير مستمر</b><span>الصور والفيديو اللي بتنزل هنا من المزرعة نفسها، مش من مكان تاني.</span></li>
  </ul>
  <h2>صور من المزرعة</h2>
  <p>المعرض كامل على <a class="inline" href="index.html#gallery">الصفحة الرئيسية</a>.</p>
  <ul class="gal">
    <li><button type="button" class="gal-item" data-full="assets/gallery/gh-a61-1200.webp" data-cap="القطيع وقت التغذية"><img src="assets/gallery/gh-a61-480.webp" alt="قطيع أغنام بيأكل البرسيم" width="480" height="480" loading="lazy"></button></li>
    <li><button type="button" class="gal-item" data-full="assets/gallery/gh-a59-1200.webp" data-cap="عجول على الحوض"><img src="assets/gallery/gh-a59-480.webp" alt="عجول بتأكل عند الحوض" width="480" height="480" loading="lazy"></button></li>
    <li><button type="button" class="gal-item" data-full="assets/gallery/gh-a02-1200.webp" data-cap="ميزان الشركة"><img src="assets/gallery/gh-a02-480.webp" alt="ميزان الوزن الأصفر" width="480" height="480" loading="lazy"></button></li>
    <li><button type="button" class="gal-item" data-full="assets/gallery/gh-a43-1200.webp" data-cap="حملان في الحظيرة"><img src="assets/gallery/gh-a43-480.webp" alt="حملان في الحظيرة" width="480" height="480" loading="lazy"></button></li>
  </ul>
  <div class="actions"><a class="btn btn-main" href="{WA_LINK}" rel="noopener">كلمنا على واتساب</a></div>
</section>'''

contact = f'''<section class="wrap page">
  <h1>تواصل</h1>
  <p class="lead">أسرع طريقة واتساب. ولو محتاج تزور المزرعة، الزيارات بمواعيد مسبقة.</p>
  <div class="actions"><a class="btn btn-main" href="{WA_LINK}" rel="noopener">واتساب</a><a class="btn btn-line" href="tel:+{WA}">اتصال</a></div>
  <ul class="contact">
    <li><b>العنوان</b><span>{ADDRESS}</span><a href="{MAP}" rel="noopener">افتح الموقع على الخريطة</a></li>
    <li><b>واتساب</b><span>01010154221</span></li>
    <li><b>مواعيد التواصل</b><span>{HOURS}</span></li>
    <li><b>مواعيد التسليم</b><span>بنتفق عليها معاك وقت التأكيد</span></li>
  </ul>
  <h2>أسئلة سريعة قبل التواصل</h2>
  <div class="faq">
    <details><summary>أقدر أزور المزرعة؟</summary><p>الزيارات بمواعيد مسبقة، عشان الشغل في المزرعة ماشي طول اليوم. كلمنا على واتساب ونتفق على الميعاد.</p></details>
    <details><summary>إيه أسرع طريقة للرد؟</summary><p>واتساب. لو مشغولين في المزرعة، الرد بيوصلك أول ما نقدر.</p></details>
    <details><summary>بتوصلوا فين؟</summary><p>التسليم من المزرعة في حلق الجمل، مركز المحمودية بالبحيرة. تفاصيل التسليم بتتفق وقت تأكيد الطلب.</p></details>
    <details><summary>إزاي أحجز جزء؟</summary><p>من صفحة <a href="book.html">احجز</a>: تختار ربع أو نصف أو كامل وتحدد التاريخ، وبعدها بنكلمك نأكد السعر والتسليم.</p></details>
  </div>
</section>'''

out = {
 "index.html": shell("index.html", "استثمار حيواني وتنمية زراعية", "TerraNex شركة للاستثمار الحيواني والتنمية الزراعية بمزرعة حقيقية في مركز المحمودية بالبحيرة.", home, '<script src="gallery.js" defer></script>'),
 "book.html": shell("book.html", "احجز", "نموذج حجز: ربع أو نصف أو كامل.", book),
 "about.html": shell("about.html", "عن المزرعة", "عن مزرعة TerraNex في مركز المحمودية بالبحيرة.", about, '<script src="gallery.js" defer></script>'),
 "contact.html": shell("contact.html", "تواصل", "تواصل مع TerraNex على واتساب.", contact),
}
for f, h in out.items():
    open(f, "w", encoding="utf-8").write(h)
print("ok", list(out))
