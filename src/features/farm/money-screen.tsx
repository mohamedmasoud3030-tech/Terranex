'use client';

import { useCallback, useEffect, useState } from 'react';
import { headProfit, listAnimals, listBarns, moneySummary, saveAnimal, type Animal, type Barn } from './store';

const today = () => new Date().toISOString().slice(0, 10);
type Filter = 'ALL' | 'SOLD' | 'ACTIVE';

const money = (value: number | null) => (value === null ? '—' : `${value.toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ج.م`);

/** المالية والأرباح: الأرقام المهمة فوق، وتفاصيل التكلفة والربحية لكل رأس. */
export function MoneyScreen() {
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [barns, setBarns] = useState<Barn[]>([]);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [selected, setSelected] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const reload = useCallback(async () => {
    const [nextAnimals, nextBarns] = await Promise.all([listAnimals(), listBarns()]);
    setAnimals(nextAnimals);
    setBarns(nextBarns);
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [nextAnimals, nextBarns] = await Promise.all([listAnimals(), listBarns()]);
      if (!alive) return;
      setAnimals(nextAnimals);
      setBarns(nextBarns);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const summary = moneySummary(animals);
  const barnName = new Map(barns.map((barn) => [barn.id, barn.name]));
  const active = animals.filter((animal) => animal.status === 'ACTIVE');
  const rows = animals.filter((animal) => {
    if (filter === 'SOLD') return animal.status === 'SOLD';
    if (filter === 'ACTIVE') return animal.status === 'ACTIVE';
    return true;
  });
  const chosen = animals.find((animal) => animal.id === selected) ?? null;
  const preview = chosen && salePrice ? Number(salePrice) - chosen.purchasePrice : null;

  async function sell(form: FormData) {
    if (!chosen) return setNotice('اختار الرأس.');
    const price = Number(form.get('salePrice') ?? 0);
    const date = String(form.get('saleDate') ?? today());
    if (!price || price <= 0) return setNotice('اكتب سعر البيع.');
    await saveAnimal({ ...chosen, status: 'SOLD', salePrice: price, saleDate: date });
    setNotice(`اتسجل بيع ${chosen.tag}، وصافي الربح ${money(price - chosen.purchasePrice)}.`);
    setSelected('');
    setSalePrice('');
    setFormOpen(false);
    await reload();
  }

  return (
    <section className="stack-lg">
      <div className="stat-grid" role="group" aria-label="أرقام المزرعة">
        <div className="stat"><span className="stat-label">رأس المال المستثمر (القطيع النشط)</span><strong className="stat-value">{money(summary.invested)}</strong></div>
        <div className="stat"><span className="stat-label">عدد الرؤوس بالمزرعة</span><strong className="stat-value">{summary.activeCount}</strong></div>
        <div className="stat"><span className="stat-label">إجمالي إيرادات المبيعات</span><strong className="stat-value">{money(summary.revenue)}</strong></div>
        <div className="stat"><span className="stat-label">عدد الرؤوس المباعة</span><strong className="stat-value">{summary.soldCount}</strong></div>
        <div className="stat"><span className="stat-label">صافي الربح المحقق</span><strong className="stat-value">{money(summary.profit)}</strong></div>
        <div className="stat"><span className="stat-label">متوسط العائد (ROI)</span><strong className="stat-value">{summary.roi === null ? '—' : `${summary.roi.toFixed(1)}%`}</strong></div>
        <div className="stat"><span className="stat-label">متوسط ربح الرأس</span><strong className="stat-value">{money(summary.averageProfit)}</strong></div>
      </div>

      {formOpen ? (
      <form
        className="card"
        onSubmit={(event) => {
          event.preventDefault();
          void sell(new FormData(event.currentTarget));
        }}
      >
        <h2>تسجيل بيع</h2>
        <label>
          <span>الرأس *</span>
          <select name="animalId" required value={selected} onChange={(event) => setSelected(event.target.value)}>
            <option value="" disabled>اختار الرأس</option>
            {active.map((animal) => <option key={animal.id} value={animal.id}>{animal.tag} — {animal.breed}</option>)}
          </select>
        </label>
        <p className="muted">سعر الشراء الأساسي: <strong>{chosen ? money(chosen.purchasePrice) : '—'}</strong></p>
        <label><span>سعر البيع *</span><input name="salePrice" type="number" min={0} step="0.01" value={salePrice} onChange={(event) => setSalePrice(event.target.value)} required /></label>
        <label><span>تاريخ البيع *</span><input name="saleDate" type="date" defaultValue={today()} required /></label>
        <p className="muted">صافي الربح المحسوب: <strong>{money(preview)}</strong></p>
        <button className="button" type="submit">تأكيد البيع وترحيل الربح</button>
        <button className="button secondary" type="button" onClick={() => setFormOpen(false)}>إلغاء</button>
        {notice ? <p className="muted" role="status">{notice}</p> : null}
      </form>
      ) : (
        <button className="button" type="button" onClick={() => setFormOpen(true)}>+ تسجيل بيع</button>
      )}

      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }} role="group" aria-label="فلاتر الربحية">
        {([['ALL', 'الكل'], ['SOLD', 'المباعة (أرباح محققة)'], ['ACTIVE', 'النشطة']] as [Filter, string][]).map(([value, label]) => (
          <button key={value} type="button" className={filter === value ? 'button' : 'button secondary'} aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {label}
          </button>
        ))}
      </div>

      <section>
        <h2>التكلفة والربحية لكل رأس</h2>
        {rows.length === 0 ? (
          <div className="empty-inline"><p className="muted"><strong>مفيش رؤوس في الفلتر ده.</strong></p></div>
        ) : (
          <div className="table-wrap">
            <table className="table-stackable">
              <caption className="sr-only">الربحية: الرقم والسلالة والعنبر وسعر الشراء والبيع والربح</caption>
              <thead>
                <tr>
                  <th scope="col">الرقم</th>
                  <th scope="col">السلالة</th>
                  <th scope="col">العنبر</th>
                  <th scope="col" className="num">شراء</th>
                  <th scope="col" className="num">بيع</th>
                  <th scope="col" className="num">الربح</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((animal) => (
                  <tr key={animal.id}>
                    <td data-label="الرقم"><strong>{animal.tag}</strong></td>
                    <td data-label="السلالة">{animal.breed}</td>
                    <td data-label="العنبر">{barnName.get(animal.barnId) ?? '—'}</td>
                    <td data-label="شراء" className="num">{money(animal.purchasePrice)}</td>
                    <td data-label="بيع" className="num">{money(animal.salePrice)}</td>
                    <td data-label="الربح" className="num">{money(headProfit(animal))}</td>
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
