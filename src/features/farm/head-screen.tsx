'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import shell from './farm-shell.module.css';
import { listAnimals, listBarns, newId, saveAnimal, type Animal, type Barn, type WeightEntry } from './store';

const today = () => new Date().toISOString().slice(0, 10);
const kilos = (value: number | null) => (value === null ? '—' : `${value} كجم`);

/** المستوى التالت: ملف الرأس — الوزن الحالي، الفرق عن الشراء، وسجل الأوزان كامل. */
export function HeadScreen({ animalId }: Readonly<{ animalId: string }>) {
  const [animal, setAnimal] = useState<Animal | null>(null);
  const [barns, setBarns] = useState<Barn[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [nowMs, setNowMs] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [weightOpen, setWeightOpen] = useState(false);

  const reload = useCallback(async () => {
    const [animals, nextBarns] = await Promise.all([listAnimals(), listBarns()]);
    setAnimal(animals.find((row) => row.id === animalId) ?? null);
    setBarns(nextBarns);
    setLoaded(true);
    setNowMs(Date.now());
  }, [animalId]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [animals, nextBarns] = await Promise.all([listAnimals(), listBarns()]);
      if (!alive) return;
      setAnimal(animals.find((row) => row.id === animalId) ?? null);
      setBarns(nextBarns);
      setLoaded(true);
      setNowMs(Date.now());
    })();
    return () => {
      alive = false;
    };
  }, [animalId]);

  if (!loaded) return <p className="muted">جارٍ التحميل…</p>;
  if (!animal) {
    return (
      <div className="empty-inline">
        <p className="muted"><strong>الرأس مش موجود.</strong> — يمكن اتمسح من الجهاز.</p>
        <Link className="button" href="/farm">رجوع إلى العنابر</Link>
      </div>
    );
  }

  const current = animal;
  const sorted = [...current.weights].sort((a, b) => a.date.localeCompare(b.date));
  const currentWeight = sorted.at(-1)?.kg ?? current.initialWeight;
  const gain = currentWeight - current.initialWeight;
  const barnName = barns.find((barn) => barn.id === current.barnId)?.name ?? '—';
  const lastWeightDate = sorted.at(-1)?.date ?? null;
  const daysSinceWeigh = lastWeightDate && nowMs
    ? Math.floor((nowMs - new Date(`${lastWeightDate}T00:00:00`).getTime()) / 86400000)
    : null;

  async function addWeight(form: FormData) {
    const kg = Number(form.get('kg') ?? 0);
    if (!kg || kg <= 0) return setNotice('اكتب الوزن بالكيلو.');
    const entry: WeightEntry = {
      id: newId(),
      date: String(form.get('date') ?? today()),
      kg,
      note: String(form.get('note') ?? '').trim() || null,
    };
    await saveAnimal({ ...current, weights: [...current.weights, entry] });
    setWeightOpen(false);
    setNotice(`اتسجل وزن ${kg} كجم.`);
    await reload();
  }

  return (
    <section className="stack-lg">
      <nav className={shell.crumbs} aria-label="مسار التنقل">
        <Link href="/farm">العنابر</Link>
        <span>›</span>
        <Link href={`/farm/barns/${current.barnId}`}>{barnName}</Link>
        <span>›</span>
        <span>رأس #{current.tag}</span>
      </nav>

      <section className={shell.headHero}>
        <div className={shell.headHeroTop}>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>{current.breed}</div>
            <div className={shell.headHeroSub}>
              {current.sex === 'MALE' ? 'ذكر' : 'أنثى'} • {barnName} • تاريخ الدخول: {current.entryDate}
            </div>
          </div>
          <span className={shell.headHeroTag}>#{current.tag}</span>
        </div>
        <div className={shell.heroActions}>
          <button className={shell.heroPrimary} type="button" onClick={() => setWeightOpen((open) => !open)}>⏱ تسجيل وزن / متابعة</button>
          <Link className={shell.heroSecondary} href="/farm/money">💰 تسجيل بيع / حساب الربح</Link>
        </div>
      </section>

      <div className="stat-grid" role="group" aria-label="أرقام الرأس">
        <div className="stat"><span className="stat-label">الوزن الحالي</span><strong className="stat-value">{kilos(currentWeight)}</strong></div>
        <div className="stat"><span className="stat-label">وزن الشراء</span><strong className="stat-value">{kilos(current.initialWeight)}</strong></div>
        <div className="stat">
          <span className="stat-label">الفرق عن الشراء</span>
          <strong className="stat-value">{gain >= 0 ? `+${gain}` : gain} كجم</strong>
          {daysSinceWeigh !== null && daysSinceWeigh > 30 ? <small className="stat-hint">آخر وزن من {daysSinceWeigh} يوم</small> : null}
        </div>
      </div>

      {weightOpen ? (
      <form
        id="weight"
        className="card"
        onSubmit={(event) => {
          event.preventDefault();
          void addWeight(new FormData(event.currentTarget));
        }}
      >
        <h2>تسجيل وزن جديد</h2>
        <p className="muted">الوزن السابق: <strong>{kilos(currentWeight)}</strong></p>
        <label><span>الوزن الجديد (كجم) *</span><input name="kg" type="number" min={0} step="0.1" required /></label>
        <label><span>التاريخ</span><input name="date" type="date" defaultValue={today()} /></label>
        <label><span>ملاحظة صحية أو تغذية (اختياري)</span><input name="note" /></label>
        <button className="button" type="submit">حفظ الوزن</button>
        <button className="button secondary" type="button" onClick={() => setWeightOpen(false)}>إلغاء</button>
        {notice ? <p className="muted" role="status">{notice}</p> : null}
      </form>
      ) : null}

      <section>
        <h2>السجل الزمني للأوزان والمتابعة الصحية</h2>
        <div className="table-wrap">
          <table className="table-stackable">
            <caption className="sr-only">سجل الأوزان: التاريخ والوزن والفرق والملاحظة</caption>
            <thead>
              <tr><th scope="col">التاريخ</th><th scope="col" className="num">الوزن</th><th scope="col" className="num">الفرق</th><th scope="col">ملاحظة</th></tr>
            </thead>
            <tbody>
              <tr>
                <td data-label="التاريخ">{current.entryDate}</td>
                <td data-label="الوزن" className="num">{kilos(current.initialWeight)}</td>
                <td data-label="الفرق" className="num">—</td>
                <td data-label="ملاحظة">وزن الشراء</td>
              </tr>
              {sorted.map((entry, index) => {
                const previous = index === 0 ? current.initialWeight : sorted[index - 1].kg;
                const delta = entry.kg - previous;
                return (
                  <tr key={entry.id}>
                    <td data-label="التاريخ">{entry.date}</td>
                    <td data-label="الوزن" className="num">{kilos(entry.kg)}</td>
                    <td data-label="الفرق" className="num">{delta >= 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)}</td>
                    <td data-label="ملاحظة">{entry.note ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>الشراء والبيع</h2>
        <dl className="detail-list">
          <div><dt>سعر الشراء</dt><dd>{current.purchasePrice.toLocaleString('ar-EG')} ج.م</dd></div>
          <div><dt>تاريخ الدخول</dt><dd>{current.entryDate}</dd></div>
          <div><dt>سعر البيع</dt><dd>{current.salePrice === null ? '—' : `${current.salePrice.toLocaleString('ar-EG')} ج.م`}</dd></div>
          <div><dt>تاريخ البيع</dt><dd>{current.saleDate ?? '—'}</dd></div>
          <div><dt>صافي الربح</dt><dd>{current.salePrice === null ? '—' : `${(current.salePrice - current.purchasePrice).toLocaleString('ar-EG')} ج.م`}</dd></div>
        </dl>
      </section>
    </section>
  );
}
