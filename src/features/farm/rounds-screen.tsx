'use client';

import { useCallback, useEffect, useState } from 'react';
import { listBarns, listRounds, newId, saveRound, type Barn, type InspectionRound } from './store';

const ITEMS = [
  { key: 'clean', label: 'نظافة العنبر' },
  { key: 'feed', label: 'توفر العلف' },
  { key: 'water', label: 'توفر المياه' },
  { key: 'health', label: 'الحالة الصحية' },
  { key: 'air', label: 'التهوية' },
] as const;

const SCORES = [
  { value: 3, label: 'تمام' },
  { value: 2, label: 'ملاحظة' },
  { value: 1, label: 'مشكلة' },
] as const;

const today = () => new Date().toISOString().slice(0, 10);

/** الجولة التفقدية: تقييم البنود الخمسة بلمسة واحدة، والحفظ، وسجل الجولات. */
export function RoundsScreen() {
  const [barns, setBarns] = useState<Barn[]>([]);
  const [rounds, setRounds] = useState<InspectionRound[]>([]);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const reload = useCallback(async () => {
    const [nextBarns, nextRounds] = await Promise.all([listBarns(), listRounds()]);
    setBarns(nextBarns);
    setRounds(nextRounds.sort((a, b) => b.date.localeCompare(a.date)));
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [nextBarns, nextRounds] = await Promise.all([listBarns(), listRounds()]);
      if (!alive) return;
      setBarns(nextBarns);
      setRounds(nextRounds.sort((a, b) => b.date.localeCompare(a.date)));
    })();
    return () => {
      alive = false;
    };
  }, []);

  const barnName = new Map(barns.map((barn) => [barn.name, barn.name]));

  async function save(form: FormData) {
    const barnId = String(form.get('barnId') ?? '');
    if (!barnId) return setNotice('اختار العنبر.');
    if (Object.keys(scores).length !== ITEMS.length) return setNotice('قيّم الخمس بنود كلها.');
    const round: InspectionRound = {
      id: newId(),
      barnId,
      supervisor: String(form.get('supervisor') ?? '').trim() || 'أحمد (مشرف المزرعة)',
      date: String(form.get('date') ?? today()),
      scores: { ...scores },
      notes: String(form.get('notes') ?? '').trim() || null,
      createdAt: new Date().toISOString(),
    };
    await saveRound(round);
    setScores({});
    setFormOpen(false);
    setNotice('اتحفظت الجولة.');
    await reload();
  }

  return (
    <section className="stack-lg">
      {formOpen ? (
      <form
        className="card"
        onSubmit={(event) => {
          event.preventDefault();
          void save(new FormData(event.currentTarget));
        }}
      >
        <h2>تسجيل جولة</h2>
        <label>
          <span>العنبر *</span>
          <select name="barnId" required defaultValue="">
            <option value="" disabled>اختار العنبر</option>
            {barns.map((barn) => <option key={barn.id} value={barn.id}>{barn.name}</option>)}
          </select>
        </label>
        <label><span>المشرف</span><input name="supervisor" defaultValue="أحمد (مشرف المزرعة)" /></label>
        <label><span>التاريخ</span><input name="date" type="date" defaultValue={today()} /></label>
        <fieldset>
          <legend>تقييم البنود</legend>
          {ITEMS.map((item) => (
            <div key={item.key} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
              <span style={{ minWidth: '7rem' }}>{item.label}</span>
              {SCORES.map((score) => (
                <button
                  key={score.value}
                  type="button"
                  className={scores[item.key] === score.value ? 'button' : 'button secondary'}
                  aria-pressed={scores[item.key] === score.value}
                  onClick={() => setScores((prev) => ({ ...prev, [item.key]: score.value }))}
                >
                  {score.label}
                </button>
              ))}
            </div>
          ))}
        </fieldset>
        <label><span>ملاحظات سريعة</span><textarea name="notes" rows={2} /></label>
        <button className="button" type="submit">اعتماد وحفظ الجولة</button>
        <button className="button secondary" type="button" onClick={() => setFormOpen(false)}>إلغاء</button>
        {notice ? <p className="muted" role="status">{notice}</p> : null}
      </form>
      ) : (
        <button className="button" type="button" onClick={() => setFormOpen(true)}>+ تسجيل جولة</button>
      )}

      <section>
        <h2>سجل الجولات</h2>
        {rounds.length === 0 ? (
          <div className="empty-inline"><p className="muted"><strong>مفيش جولات مسجلة.</strong> — أول جولة تتحفظ هتظهر هنا.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="table-stackable">
              <caption className="sr-only">سجل الجولات: التاريخ والعنبر والمشرف والملاحظات</caption>
              <thead>
                <tr><th scope="col">التاريخ</th><th scope="col">العنبر</th><th scope="col">المشرف</th><th scope="col">الملاحظات</th></tr>
              </thead>
              <tbody>
                {rounds.map((round) => (
                  <tr key={round.id}>
                    <td data-label="التاريخ">{round.date}</td>
                    <td data-label="العنبر">{barnName.get(round.barnId) ?? barns.find((b) => b.id === round.barnId)?.name ?? '—'}</td>
                    <td data-label="المشرف">{round.supervisor}</td>
                    <td data-label="الملاحظات">{round.notes ?? '—'}</td>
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
