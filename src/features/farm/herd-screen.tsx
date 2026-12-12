'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import shell from './farm-shell.module.css';
import {
  BREEDS,
  herdCounts,
  listAnimals,
  listBarns,
  newId,
  saveAnimal,
  saveBarn,
  type Animal,
  type Barn,
  type BarnCategory,
} from './store';

const CATEGORY_LABEL: Record<BarnCategory, string> = {
  CATTLE: 'عنبر أبقار/عجول',
  SHEEP: 'عنبر أغنام/ماعز',
};

const today = () => new Date().toISOString().slice(0, 10);

/**
 * العنابر والقطيع: أعداد القطيع النشط، الفلاتر، وكروت العنابر بأرقامها.
 * كل رقم هنا جاي من الجهاز نفسه؛ ولو مفيش رؤوس مسجلة بيظهر صفر ورسالة واضحة.
 */
export function HerdScreen() {
  const [barns, setBarns] = useState<Barn[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const searchParams = useSearchParams();
  const router = useRouter();
  const formParam = searchParams.get('form');
  const barnParam = searchParams.get('barn');
  const [formState, setFormState] = useState<'barn' | 'animal' | null>(null);
  // العنبر اللي المستخدم جاي منه، عشان النموذج يفتح عليه والرجوع يبقى لنفس العنبر.
  const originBarn = barnParam;
  // اختيار العنبر في النموذج: بيتحدد من اللي جاي منه، والمستخدم يقدر يغيّره.
  const [barnChoice, setBarnChoice] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  // زرار الهيدر بيوصل بـ ?form=animal، فحالة الفتح بتتقرأ من اللينك على طول
  // بدل ما نغيّر اللينك في نفس اللحظة (ده كان بيرجّع الصفحة لحالتها الأولى).
  const openForm: 'barn' | 'animal' | null = formState ?? (formParam === 'animal' ? 'animal' : null);

  // القفل بيمسح الباراميتر، عشان الضغط على الزرار تاني يفتح النموذج من جديد.
  const closeForm = useCallback(() => {
    setFormState(null);
    if (formParam || barnParam) router.replace('/farm', { scroll: false });
  }, [barnParam, formParam, router]);

  const reload = useCallback(async () => {
    const [nextBarns, nextAnimals] = await Promise.all([listBarns(), listAnimals()]);
    setBarns(nextBarns);
    setAnimals(nextAnimals);
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [nextBarns, nextAnimals] = await Promise.all([listBarns(), listAnimals()]);
      if (!alive) return;
      setBarns(nextBarns);
      setAnimals(nextAnimals);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const counts = herdCounts(barns, animals);
  const barnName = new Map(barns.map((barn) => [barn.id, barn.name]));
  const activeIn = (barnId: string) =>
    animals.filter((animal) => animal.barnId === barnId && animal.status === 'ACTIVE').length;

  async function addBarn(form: FormData) {
    const barn: Barn = {
      id: newId(),
      name: String(form.get('name') ?? '').trim(),
      category: (String(form.get('category') ?? 'CATTLE') as BarnCategory),
      capacity: Number(form.get('capacity') ?? 0),
      createdAt: new Date().toISOString(),
    };
    if (!barn.name) return setNotice('اكتب اسم العنبر.');
    await saveBarn(barn);
    closeForm();
    setNotice(`اتعمل عنبر «${barn.name}».`);
    await reload();
  }

  async function addAnimal(form: FormData) {
    const barnId = String(form.get('barnId') ?? '');
    const animal: Animal = {
      id: newId(),
      tag: String(form.get('tag') ?? '').trim(),
      barnId,
      breed: String(form.get('breed') ?? BREEDS[0]),
      sex: String(form.get('sex') ?? 'FEMALE') === 'MALE' ? 'MALE' : 'FEMALE',
      purchasePrice: Number(form.get('purchasePrice') ?? 0),
      entryDate: String(form.get('entryDate') ?? today()),
      initialWeight: Number(form.get('initialWeight') ?? 0),
      status: 'ACTIVE',
      salePrice: null,
      saleDate: null,
      weights: [],
      createdAt: new Date().toISOString(),
    };
    if (!animal.tag) return setNotice('اكتب رقم الأذن/الكود.');
    if (!barnId) return setNotice('اختار العنبر.');
    if (animals.some((row) => row.tag.trim() === animal.tag)) {
      return setNotice(`الرقم ${animal.tag} مسجل بالفعل لرأس تاني. اختار رقم أذن مختلف.`);
    }
    await saveAnimal(animal);
    setFormState(null);
    setNotice(`اتسجل الرأس ${animal.tag}.`);
    await reload();
    if (originBarn && originBarn === animal.barnId) {
      router.replace(`/farm/barns/${originBarn}`, { scroll: false });
    } else if (formParam || barnParam) {
      router.replace('/farm', { scroll: false });
    }
  }

  return (
    <section className="stack-lg">
      <div className={shell.counterGrid} role="group" aria-label="إجمالي القطيع النشط">
        <div className={shell.counter}>
          <span className={shell.counterLabel}>إجمالي القطيع النشط</span>
          <span className={`${shell.counterValue} ${shell.counterTotal}`}>{counts.total}</span>
        </div>
        <div className={shell.counter}>
          <span className={shell.counterLabel}>أبقار/عجول</span>
          <span className={`${shell.counterValue} ${shell.counterCattle}`}>{counts.cattle}</span>
        </div>
        <div className={shell.counter}>
          <span className={shell.counterLabel}>أغنام/ماعز</span>
          <span className={`${shell.counterValue} ${shell.counterSheep}`}>{counts.sheep}</span>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button type="button" className="button" onClick={() => (openForm === 'barn' ? closeForm() : setFormState('barn'))}>
          عنبر جديد
        </button>
      </div>

      {notice ? <p className="muted" role="status">{notice}</p> : null}

      {openForm === 'barn' ? (
        <form
          className="card"
          onSubmit={(event) => {
            event.preventDefault();
            void addBarn(new FormData(event.currentTarget));
          }}
        >
          <h2>عنبر جديد</h2>
          <label><span>اسم العنبر *</span><input name="name" required /></label>
          <label>
            <span>التصنيف</span>
            <select name="category" defaultValue="CATTLE">
              <option value="CATTLE">عنبر أبقار/عجول</option>
              <option value="SHEEP">عنبر أغنام/ماعز</option>
            </select>
          </label>
          <label><span>السعة *</span><input name="capacity" type="number" min={1} required /></label>
          <button className="button" type="submit">حفظ العنبر</button>
          <button className="button secondary" type="button" onClick={closeForm}>إلغاء</button>
        </form>
      ) : null}

      {openForm === 'animal' ? (
        <form
          className="card"
          onSubmit={(event) => {
            event.preventDefault();
            void addAnimal(new FormData(event.currentTarget));
          }}
        >
          <h2>إضافة رأس جديدة</h2>
          <label><span>رقم الأذن/الكود *</span><input name="tag" required /></label>
          <label>
            <span>العنبر *</span>
            <select
              name="barnId"
              required
              value={barnChoice || originBarn || ''}
              onChange={(event) => setBarnChoice(event.target.value)}
            >
              <option value="" disabled>اختار العنبر</option>
              {barns.map((barn) => <option key={barn.id} value={barn.id}>{barn.name}</option>)}
            </select>
          </label>
          <label>
            <span>النوع/السلالة *</span>
            <select name="breed" defaultValue={BREEDS[0]}>
              {BREEDS.map((breed) => <option key={breed} value={breed}>{breed}</option>)}
            </select>
          </label>
          <label>
            <span>الجنس *</span>
            <select name="sex" defaultValue="FEMALE">
              <option value="FEMALE">أنثى أم / عجلة</option>
              <option value="MALE">ذكر تسمين / طلوقة</option>
            </select>
          </label>
          <label><span>سعر الشراء *</span><input name="purchasePrice" type="number" min={0} step="0.01" required /></label>
          <label><span>تاريخ الدخول/الشراء *</span><input name="entryDate" type="date" defaultValue={today()} required /></label>
          <label><span>الوزن الابتدائي (كجم) *</span><input name="initialWeight" type="number" min={0} step="0.1" required /></label>
          <button className="button" type="submit" disabled={barns.length === 0}>حفظ الرأس</button>
          <button className="button secondary" type="button" onClick={closeForm}>إلغاء</button>
          {barns.length === 0 ? <p className="muted">اعمل عنبر الأول، الرأس بيتحط في عنبر.</p> : null}
        </form>
      ) : null}

      <section>
        <h2>العنابر</h2>
        {barns.length === 0 ? (
          <div className="empty-inline"><p className="muted"><strong>مفيش عنابر.</strong> — ابدأ بـ«عنبر جديد»، وبعدها سجّل الرؤوس.</p></div>
        ) : (
          <div className={shell.cardGrid}>
            {barns.map((barn) => {
              const inside = animals.filter((animal) => animal.barnId === barn.id && animal.status === 'ACTIVE');
              const males = inside.filter((animal) => animal.sex === 'MALE').length;
              const females = inside.length - males;
              const percent = barn.capacity > 0 ? Math.min(100, Math.round((inside.length / barn.capacity) * 100)) : 0;
              return (
                <article className={shell.card} key={barn.id}>
                  <div className={shell.cardTop}>
                    <div>
                      <div className={shell.cardTitle}>{barn.name}</div>
                      <div className={shell.cardSub}>{CATEGORY_LABEL[barn.category]}</div>
                    </div>
                  </div>
                  <div className={shell.cardSub}>العدد الحالي: {inside.length} / {barn.capacity}</div>
                  <div className={shell.cardSub}>ذكور: {males} | إناث: {females}</div>
                  <div className={shell.fillTrack}><div className={shell.fillBar} style={{ width: `${percent}%` }} /></div>
                  <Link className={shell.cardLink} href={`/farm/barns/${barn.id}`}>فتح قائمة المواشي ←</Link>
                </article>
              );
            })}
          </div>
        )}
      </section>

    </section>
  );
}
