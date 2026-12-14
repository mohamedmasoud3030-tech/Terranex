import React from 'react';

export interface HeroStat {
  value: string;
  label: string;
  /** لو موجودة، الرقم بيتحول لزرار بيفتح القايمة المفلترة. */
  onClick?: () => void;
  /** الرقم بياخد عرض الصف كله (في الشبكة اللي فيها أكتر من ٣ أرقام). */
  wide?: boolean;
}

interface PageHeroProps {
  /** سطر صغير فوق الرقم (التاريخ أو وصف قصير). */
  kicker?: string;
  /** الرقم الأساسي في الصفحة. */
  value: string;
  /** وحدة الرقم (رأس، كجم...). */
  unit?: string;
  /** شارة على الطرف الآخر من الكارت (عدد العنابر، عدد الأصناف...). */
  chip?: string;
  /** أرقام صغيرة تحت الرقم الأساسي (٣ في شريط واحد، وأكتر في شبكة كروت). */
  stats?: HeroStat[];
  /** شريط سفلي داخل الكارت (حالة الجولة، آخر تحديث...). */
  footer?: React.ReactNode;
}

/**
 * الكارت الأخضر البارز اللي بيفتتح كل صفحة: أهم رقم في الصفحة في النص،
 * وتحته أرقام مساعدة، وشريط حالة في الآخر. نفس شكل شاشة «اليوم».
 */
export const PageHero: React.FC<PageHeroProps> = ({ kicker, value, unit, chip, stats, footer }) => (
  <section className="rounded-3xl bg-[#15693E] text-white overflow-hidden shadow-sm">
    <div className="px-4 pt-4 pb-3.5">
      <div className="flex items-start justify-between gap-3">
        <div>
          {kicker ? <div className="text-sm font-medium text-white/85">{kicker}</div> : null}
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-6xl font-extrabold tabular-nums leading-none">{value}</span>
            {unit ? <span className="text-base font-bold text-white/85">{unit}</span> : null}
          </div>
        </div>
        {chip ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-bold whitespace-nowrap">
            {chip}
          </span>
        ) : null}
      </div>

      {stats && stats.length === 3 ? (
        <div className="mt-3.5 grid grid-cols-3 divide-x divide-x-reverse divide-white/20 rounded-2xl bg-white/10 py-2.5 text-center">
          {stats.map((stat) =>
            stat.onClick ? (
              <button
                key={stat.label}
                type="button"
                onClick={stat.onClick}
                className="px-1 min-h-[56px] rounded-xl flex flex-col items-center justify-center active:bg-white/10"
                aria-label={`عرض قايمة ${stat.label}`}
              >
                <div className="text-xl font-extrabold tabular-nums leading-none">{stat.value}</div>
                <div className="mt-1 text-xs font-bold text-white/85">{stat.label}</div>
              </button>
            ) : (
              <div key={stat.label} className="px-1 py-2.5">
                <div className="text-xl font-extrabold tabular-nums leading-none">{stat.value}</div>
                <div className="mt-1 text-xs font-bold text-white/85">{stat.label}</div>
              </div>
            ),
          )}
        </div>
      ) : stats && stats.length > 0 ? (
        <div className="mt-3.5 grid grid-cols-2 gap-2">
          {stats.map((stat) => {
            const inner = stat.wide ? (
              <>
                <span className="text-xs font-bold text-white/85">{stat.label}</span>
                <span className="text-lg font-extrabold tabular-nums leading-none">{stat.value}</span>
              </>
            ) : (
              <>
                <div className="text-2xl font-extrabold tabular-nums leading-none">{stat.value}</div>
                <div className="mt-1.5 text-xs font-bold text-white/85">{stat.label}</div>
              </>
            );
            const cls = stat.wide
              ? 'col-span-2 min-h-[48px] rounded-2xl bg-white/10 px-3 flex items-center justify-between gap-3'
              : 'min-h-[64px] rounded-2xl bg-white/10 px-2 py-2 flex flex-col items-center justify-center';
            return stat.onClick ? (
              <button
                key={stat.label}
                type="button"
                onClick={stat.onClick}
                className={`${cls} active:bg-white/20`}
                aria-label={`عرض قايمة ${stat.label}`}
              >
                {inner}
              </button>
            ) : (
              <div key={stat.label} className={cls}>
                {inner}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>

    {footer ? (
      <div className="bg-[#115433] px-4 py-2.5 flex items-center justify-between gap-2 text-sm font-bold">
        {footer}
      </div>
    ) : null}
  </section>
);
