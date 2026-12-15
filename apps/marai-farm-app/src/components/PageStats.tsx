import React from 'react';

export interface PageStat {
  value: string;
  label: string;
}

interface PageStatsProps {
  items: PageStat[];
  note?: React.ReactNode;
}

/**
 * شريط أرقام صغير بيقعد فوق الشاشات الداخلية بدل الكارت الأخضر الكبير،
 * لأن الكارت الأخضر بقى لشاشة «الرئيسية» بس.
 */
export const PageStats: React.FC<PageStatsProps> = ({ items, note }) => (
  <section className="rounded-2xl border border-[#E2E6DF] bg-white px-3 py-2.5">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {items.map((item) => (
        <span key={item.label} className="flex items-baseline gap-1.5">
          <span className="text-sm font-extrabold text-[#141C16] tabular-nums leading-none">
            {item.value}
          </span>
          <span className="text-[11px] font-bold text-[#526056]">{item.label}</span>
        </span>
      ))}
    </div>
    {note ? <div className="mt-1.5 text-[11px] font-medium text-[#526056]">{note}</div> : null}
  </section>
);
