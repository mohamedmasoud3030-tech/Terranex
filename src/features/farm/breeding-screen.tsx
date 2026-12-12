'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatDate, isolate, kilos } from './format';
import {
  listAnimals,
  listBarns,
  listBirths,
  listBreedings,
  newId,
  saveAnimal,
  saveBirth,
  saveBreeding,
  type Animal,
  type Barn,
  type Birth,
  type Breeding,
} from './store';

const GESTATION = [
  { label: 'أبقار (283 يوم)', days: 283 },
  { label: 'جاموس (310 يوم)', days: 310 },
  { label: 'أغنام/ماعز (150 يوم)', days: 150 },
] as const;

const today = () => new Date().toISOString().slice(0, 10);
/** Adds days on the calendar date itself, so a local timezone can never shift it. */
const addDays = (date: string, days: number) => {
  const [year, month, day] = date.split('-').map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + days));
  return value.toISOString().slice(0, 10);
};

/** التناسل والولادات: تلقيح بموعد ولادة محسوب، وولادة بتضيف المولود للقطيع. */
export function BreedingScreen() {
  const [barns, setBarns] = useState<Barn[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [breedings, setBreedings] = useState<Breeding[]>([]);
  const [births, setBirths] = useState<Birth[]>([]);
  const [gestation, setGestation] = useState(283);
  const [date, setDate] = useState(today());
  const [notice, setNotice] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState<'none' | 'breeding' | 'birth'>('none');

  const reload = useCallback(async () => {
    const [nextBarns, nextAnimals, nextBreedings, nextBirths] = await Promise.all([
      listBarns(),
      listAnimals(),
      listBreedings(),
      listBirths(),
    ]);
    setBarns(nextBarns);
    setAnimals(nextAnimals);
    setBreedings(nextBreedings);
    setBirths(nextBirths);
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [nextBarns, nextAnimals, nextBreedings, nextBirths] = await Promise.all([
        listBarns(),
        listAnimals(),
        listBreedings(),
        listBirths(),
      ]);
      if (!alive) return;
      setBarns(nextBarns);
      setAnimals(nextAnimals);
      setBreedings(nextBreedings);
      setBirths(nextBirths);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // A newborn stays in the herd but is nobody's mother yet, and a mother whose
  // pregnancy was already closed cannot be delivered twice.
  const bornTags = new Set(births.map((row) => row.calfTag));
  const openPregnancy = new Map(breedings.filter((row) => !row.completed).map((row) => [row.motherId, row]));
  const mothers = animals.filter(
    (animal) => animal.sex === 'FEMALE' && animal.status === 'ACTIVE' && !bornTags.has(animal.tag),
  );
  const tagOf = new Map(animals.map((animal) => [animal.id, animal.tag]));

  async function saveBreedingForm(form: FormData) {
    const motherId = String(form.get('motherId') ?? '');
    if (!motherId) return setNotice('اختار الأم.');
    const breeding: Breeding = {
      id: newId(),
      motherId,
      date,
      gestationDays: gestation,
      dueDate: addDays(date, gestation),
      notes: String(form.get('notes') ?? '').trim() || null,
      createdAt: new Date().toISOString(),
    };
    await saveBreeding(breeding);
    setFormOpen('none');
    setNotice(`اتسجل التلقيح، الولادة المتوقعة ${isolate(formatDate(breeding.dueDate))}.`);
    await reload();
  }

  async function saveBirthForm(form: FormData) {
    const motherId = String(form.get('motherId') ?? '');
    const mother = animals.find((animal) => animal.id === motherId);
    const calfTag = String(form.get('calfTag') ?? '').trim();
    if (!openPregnancy.has(motherId)) return setNotice('مفيش حمل مفتوح للأم دي. سجّل تلقيح الأول.');
    if (animals.some((row) => row.tag.trim() === calfTag)) return setNotice(`الرقم ${calfTag} مسجل بالفعل.`);
    const birthWeight = Number(form.get('birthWeight') ?? 0);
    if (!mother || !calfTag) return setNotice('اختار الأم واكتب رقم المولود.');
    const birthDate = String(form.get('date') ?? today());
    const birth: Birth = {
      id: newId(),
      motherId,
      calfTag,
      sex: String(form.get('sex') ?? 'FEMALE') === 'MALE' ? 'MALE' : 'FEMALE',
      birthWeight,
      date: birthDate,
      createdAt: new Date().toISOString(),
    };
    await saveBirth(birth);
    // The newborn joins the herd in the same barn, with no purchase cost.
    await saveAnimal({
      id: newId(),
      tag: calfTag,
      barnId: mother.barnId,
      breed: mother.breed,
      sex: birth.sex,
      purchasePrice: 0,
      entryDate: birthDate,
      initialWeight: birthWeight,
      status: 'ACTIVE',
      salePrice: null,
      saleDate: null,
      weights: [],
      createdAt: new Date().toISOString(),
    });
    const pregnancy = openPregnancy.get(motherId);
    if (pregnancy) await saveBreeding({ ...pregnancy, completed: true });
    setFormOpen('none');
    setNotice(`اتسجلت الولادة، والمولود ${calfTag} بقى في نفس العنبر.`);
    await reload();
  }

  return (
    <section className="stack-lg">
      {mothers.length === 0 ? (
        <div className="empty-inline"><p className="muted"><strong>مفيش إناث نشطة مسجلة.</strong> — سجّل أمهاتك الأول من تبويب العنابر والقطيع.</p></div>
      ) : null}

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button className="button" type="button" onClick={() => setFormOpen(formOpen === 'breeding' ? 'none' : 'breeding')}>+ تسجيل تلقيح</button>
        <button className="button secondary" type="button" onClick={() => setFormOpen(formOpen === 'birth' ? 'none' : 'birth')}>+ تسجيل ولادة</button>
      </div>

      {formOpen === 'breeding' ? (
      <form
        className="card"
        onSubmit={(event) => {
          event.preventDefault();
          void saveBreedingForm(new FormData(event.currentTarget));
        }}
      >
        <h2>تسجيل تلقيح</h2>
        <label>
          <span>الأم *</span>
          <select name="motherId" required defaultValue="">
            <option value="" disabled>اختار الأم</option>
            {mothers.map((animal) => <option key={animal.id} value={animal.id}>{animal.tag} — {animal.breed}</option>)}
          </select>
        </label>
        <label><span>تاريخ التلقيح *</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label>
          <span>مدة الحمل</span>
          <select value={gestation} onChange={(event) => setGestation(Number(event.target.value))}>
            {GESTATION.map((option) => <option key={option.days} value={option.days}>{option.label}</option>)}
          </select>
        </label>
        <p className="muted">موعد الولادة المتوقع: <strong>{addDays(date, gestation)}</strong></p>
        <label><span>ملاحظات</span><input name="notes" /></label>
        <button className="button" type="submit">حفظ التلقيح</button>
      </form>
      ) : null}

      {formOpen === 'birth' ? (
      <form
        className="card"
        onSubmit={(event) => {
          event.preventDefault();
          void saveBirthForm(new FormData(event.currentTarget));
        }}
      >
        <h2>تسجيل ولادة</h2>
        <label>
          <span>الأم *</span>
          <select name="motherId" required defaultValue="">
            <option value="" disabled>اختار الأم</option>
            {mothers.map((animal) => <option key={animal.id} value={animal.id}>{animal.tag} — {animal.breed}</option>)}
          </select>
        </label>
        <label><span>رقم أذن المولود *</span><input name="calfTag" required /></label>
        <label>
          <span>الجنس *</span>
          <select name="sex" defaultValue="FEMALE"><option value="FEMALE">أنثى</option><option value="MALE">ذكر</option></select>
        </label>
        <label><span>وزن الولادة (كجم) *</span><input name="birthWeight" type="number" min={0} step="0.1" required /></label>
        <label><span>تاريخ الولادة</span><input name="date" type="date" defaultValue={today()} /></label>
        <button className="button" type="submit">حفظ الولادة</button>
        {notice ? <p className="muted" role="status">{notice}</p> : null}
      </form>
      ) : null}

      <section>
        <h2>التلقيحات</h2>
        {breedings.length === 0 ? (
          <div className="empty-inline"><p className="muted"><strong>مفيش تلقيحات مسجلة.</strong></p></div>
        ) : (
          <div className="table-wrap">
            <table className="table-stackable">
              <caption className="sr-only">التلقيحات: الأم والتاريخ ومدة الحمل والولادة المتوقعة</caption>
              <thead><tr><th scope="col">الأم</th><th scope="col">التلقيح</th><th scope="col">الحمل</th><th scope="col">الولادة المتوقعة</th></tr></thead>
              <tbody>
                {breedings.map((row) => (
                  <tr key={row.id}>
                    <td data-label="الأم">{tagOf.get(row.motherId) ?? '—'}</td>
                    <td data-label="التلقيح"><bdi>{formatDate(row.date)}</bdi></td>
                    <td data-label="الحمل">{row.gestationDays} يوم</td>
                    <td data-label="الولادة المتوقعة">{row.completed ? 'تمت الولادة ✓' : <bdi>{formatDate(row.dueDate)}</bdi>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2>الولادات</h2>
        {births.length === 0 ? (
          <div className="empty-inline"><p className="muted"><strong>مفيش ولادات مسجلة.</strong></p></div>
        ) : (
          <div className="table-wrap">
            <table className="table-stackable">
              <caption className="sr-only">الولادات: التاريخ والأم ورقم المولود والجنس والوزن</caption>
              <thead><tr><th scope="col">التاريخ</th><th scope="col">الأم</th><th scope="col">المولود</th><th scope="col">الجنس</th><th scope="col">الوزن</th></tr></thead>
              <tbody>
                {births.map((row) => (
                  <tr key={row.id}>
                    <td data-label="التاريخ"><bdi>{formatDate(row.date)}</bdi></td>
                    <td data-label="الأم">{tagOf.get(row.motherId) ?? '—'}</td>
                    <td data-label="المولود">{row.calfTag}</td>
                    <td data-label="الجنس">{row.sex === 'MALE' ? 'ذكر' : 'أنثى'}</td>
                    <td data-label="الوزن">{kilos(row.birthWeight)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
