'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import shell from './farm-shell.module.css';
import {
  BREEDS,
  herdCounts,
  listAnimals,
  listBarns,
  listRounds,
  newId,
  saveAnimal,
  saveBarn,
  type Animal,
  type Barn,
  type BarnCategory,
  type InspectionRound,
} from './store';

const CATEGORY_LABEL: Record<BarnCategory, string> = {
  CATTLE: 'عنبر أبقار/عجول',
  SHEEP: 'عنبر أغنام/ماعز',
};

type Filter = 'ALL' | 'ACTIVE' | 'FEMALE' | 'MALE' | 'SOLD';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'ALL', label: 'الكل' },
  { value: 'ACTIVE', label: 'نشط بالمزرعة' },
  { value: 'FEMALE', label: 'إناث (أمهات)' },
  { value: 'MALE', label: 'ذكور (تسمين)' },
  { value: 'SOLD', label: 'مباعة' },
];

const today = () => new Date().toISOString().slice(0, 10);

/**
 * العنابر والقطيع: أعداد القطيع النشط، الفلاتر، وكروت العنابر بأرقامها.
 * كل رقم هنا جاي من الجهاز نفسه؛ ولو مفيش رؤوس مسجلة بيظهر صفر ورسالة واضحة.
 */
export function HerdScreen() {
  const [barns, setBarns] = useState<Barn[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [rounds, setRounds] = useState<InspectionRound[]>([]);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');
  const [openForm, setOpenForm] = useState<'barn' | 'animal' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const [nextBarns, nextAnimals, nextRounds] = await Promise.all([listBarns(), listAnimals(), listRounds()]);
    setBarns(nextBarns);
    setAnimals(nextAnimals);
    setRounds(nextRounds);
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [nextBarns, nextAnimals, nextRounds] = await Promise.all([listBarns(), listAnimals(), listRounds()]);
      if (!alive) return;
      setBarns(nextBarns);
      setAnimals(nextAnimals);
      setRounds(nextRounds);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const counts = herdCounts(barns, animals);
  const term = search.trim();
  const visible = animals.filter((animal) => {
    if (filter === 'ACTIVE' && animal.status !== 'ACTIVE') return false;
    if (filter === 'FEMALE' && !(animal.status === 'ACTIVE' && animal.sex === 'FEMALE')) return false;
    if (filter === 'MALE' && !(animal.status === 'ACTIVE' && animal.sex === 'MALE')) return false;
    if (filter === 'SOLD' && animal.status !== 'SOLD') return false;
    if (!term) return true;
    return animal.tag.includes(term) || animal.breed.includes(term);
  });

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
    setOpenForm(null);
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
    await saveAnimal(animal);
    setOpenForm(null);
    setNotice(`اتسجل الرأس ${animal.tag}.`);
    await reload();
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

      <label className={shell.searchRow}>
        <span aria-hidden>🔍</span>
        <input
          className={shell.searchInput}
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="بحث برقم الأذن أو النوع..."
          aria-label="بحث برقم الأذن أو النوع"
        />
      </label>

      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }} role="group" aria-label="فلاتر القطيع">
        {FILTERS.map((item) => (
          <button
            key={item.value}
            type="button"
            className={filter === item.value ? 'button' : 'button secondary'}
            aria-pressed={filter === item.value}
            onClick={() => setFilter(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button type="button" className="button" onClick={() => setOpenForm(openForm === 'barn' ? null : 'barn')}>
          عنبر جديد
        </button>
        <button type="button" className="button secondary" onClick={() => setOpenForm(openForm === 'animal' ? null : 'animal')}>
          إضافة رأس جديدة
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
            <select name="barnId" required defaultValue="">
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
              const unhealthy = rounds.some((round) => round.barnId === barn.id && Object.values(round.scores).some((score) => score < 3));
              const percent = barn.capacity > 0 ? Math.min(100, Math.round((inside.length / barn.capacity) * 100)) : 0;
              return (
                <article className={shell.card} key={barn.id}>
                  <div className={shell.cardTop}>
                    <div>
                      <div className={shell.cardTitle}>{barn.name}</div>
                      <div className={shell.cardSub}>{CATEGORY_LABEL[barn.category]}</div>
                    </div>
                    <span className={unhealthy ? shell.pillAlert : shell.pillOk}>{unhealthy ? '⚠ تنبيه صحي' : '✓ مستقر'}</span>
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

      <section>
        <h2>الرؤوس</h2>
        {visible.length === 0 ? (
          <div className="empty-inline"><p className="muted"><strong>مفيش رؤوس في الفلتر ده.</strong> — سجّل رأس جديدة أو غيّر الفلتر.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="table-stackable">
              <caption className="sr-only">الرؤوس: الرقم والسلالة والجنس والعنبر والوزن والحالة</caption>
              <thead>
                <tr>
                  <th scope="col">الرقم</th>
                  <th scope="col">السلالة</th>
                  <th scope="col">الجنس</th>
                  <th scope="col">العنبر</th>
                  <th scope="col">الوزن</th>
                  <th scope="col">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((animal) => {
                  const lastWeight = animal.weights.at(-1)?.kg ?? animal.initialWeight;
                  return (
                    <tr key={animal.id}>
                      <td data-label="الرقم">
                        <Link href={`/farm/heads/${animal.id}`}><strong>{animal.tag}</strong></Link>
                      </td>
                      <td data-label="السلالة">{animal.breed}</td>
                      <td data-label="الجنس">{animal.sex === 'MALE' ? 'ذكر' : 'أنثى'}</td>
                      <td data-label="العنبر">{barnName.get(animal.barnId) ?? '—'}</td>
                      <td data-label="الوزن">{lastWeight} كجم</td>
                      <td data-label="الحالة">{animal.status === 'SOLD' ? 'مباع' : 'نشط'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
