'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import shell from './farm-shell.module.css';
import { listAnimals, listBarns, type Animal, type Barn } from './store';

const CATEGORY_LABEL = { CATTLE: 'عنبر أبقار/عجول', SHEEP: 'عنبر أغنام/ماعز' } as const;

const weightOf = (animal: Animal) => {
  const sorted = [...animal.weights].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.at(-1)?.kg ?? animal.initialWeight;
};

/** المستوى الثاني: كروت الرؤوس اللي جوه العنبر، والرقم بيفتح الملف الكامل. */
export function BarnScreen({ barnId }: Readonly<{ barnId: string }>) {
  const [barn, setBarn] = useState<Barn | null>(null);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [barns, nextAnimals] = await Promise.all([listBarns(), listAnimals()]);
      if (!alive) return;
      setBarn(barns.find((row) => row.id === barnId) ?? null);
      setAnimals(nextAnimals);
      setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, [barnId]);

  if (!loaded) return <p className="muted">جارٍ التحميل…</p>;
  if (!barn) {
    return (
      <div className="empty-inline">
        <p className="muted"><strong>العنبر مش موجود.</strong></p>
        <Link className="button" href="/farm">رجوع إلى العنابر</Link>
      </div>
    );
  }

  const inside = animals.filter((animal) => animal.barnId === barnId && animal.status === 'ACTIVE');

  return (
    <section className="stack-lg">
      <nav className={shell.crumbs} aria-label="مسار التنقل">
        <Link href="/farm">العنابر</Link>
        <span>›</span>
        <span>{barn.name}</span>
      </nav>

      {inside.length === 0 ? (
        <div className="empty-inline"><p className="muted"><strong>مفيش رؤوس في العنبر.</strong> — سجّل رأس جديدة وهيظهر هنا بكارت.</p></div>
      ) : (
        <div className={shell.cardGrid}>
          {inside.map((animal) => {
            const current = weightOf(animal);
            const gain = current - animal.initialWeight;
            return (
              <article className={shell.card} key={animal.id}>
                <div className={shell.cardTop}>
                  <div>
                    <div className={shell.cardTitle}>{animal.breed}</div>
                    <div className={shell.cardSub}>
                      {animal.sex === 'MALE' ? 'ذكر' : 'أنثى'} • دخول {animal.entryDate}
                    </div>
                  </div>
                  <span className={shell.headTag}>#{animal.tag}</span>
                </div>
                <div className={shell.pairRow}>
                  <div className={shell.pairBox}>
                    <span className={shell.pairLabel}>الوزن الحالي (الزيادة)</span>
                    <span className={shell.pairValue}>{current} كجم</span>
                    <span className={shell.gain}>{gain >= 0 ? `+${gain}` : gain} كجم</span>
                  </div>
                  <div className={shell.pairBox}>
                    <span className={shell.pairLabel}>سعر الشراء</span>
                    <span className={shell.pairValue}>{animal.purchasePrice.toLocaleString('ar-EG')} ج.م</span>
                  </div>
                </div>
                <Link className={shell.cardLink} href={`/farm/heads/${animal.id}`}>عرض الملف والسجل الكامل ←</Link>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
