import Link from 'next/link';
import { formatMinorUnits } from '@/shared/money';
import { formatBps } from '@/features/livestock/batch-money';
import { getBatchPartners } from '@/features/livestock/batch-money-queries';
import { loadPilotBatch } from '../_data';
import { pilotMoneyFigures } from '../figures';

export const dynamic = 'force-dynamic';

export default async function PilotMoneyPage() {
  const loaded = await loadPilotBatch();
  if (!loaded) {
    return (
      <>
        <h1 className="pilot-title">الفلوس</h1>
        <p className="pilot-note">مفيش دفعة مسجلة.</p>
        <Link className="pilot-back" href="/pilot">
          رجوع
        </Link>
      </>
    );
  }
  const { project, batch } = loaded;
  const partners = await getBatchPartners(project.id);
  const money = pilotMoneyFigures(batch, partners, batch.currency);
  const amount = (value: bigint) => formatMinorUnits(value, batch.currency);
  const estimate = money.estimated ? ' — تقديري' : '';
  return (
    <>
      <h1 className="pilot-title">الفلوس</h1>
      <div className="pilot-numbers">
        <div className="pilot-number">
          <b>{amount(money.moneyInMinor)}</b>
          <span>دخل من الشركاء</span>
        </div>
        <div className="pilot-number">
          <b>{amount(money.revenueMinor)}</b>
          <span>إيراد</span>
        </div>
        <div className="pilot-number">
          <b>{amount(money.profitMinor)}</b>
          <span>ربح{estimate}</span>
        </div>
        <div className="pilot-number">
          <b>{amount(money.companyShareMinor)}</b>
          <span>نصيب الشركة {formatBps(money.companyShareBps)}{estimate}</span>
        </div>
      </div>
      <p className="pilot-note">
        الربح = الإيراد ناقص المصروف. نصيب الشركة من الربح بس، والباقي للمشاركين.
      </p>
      {money.estimated ? (
        <p className="pilot-note">
          الدفعة لسه مفتوحة، فالربح ونصيب الشركة أرقام تقديرية على اللي مسجل، وبتتثبت بعد الإقفال.
        </p>
      ) : null}
      <p className="pilot-note">المصروف والفاضل في الشاشة الرئيسية.</p>
      <Link className="pilot-back" href="/pilot">
        رجوع
      </Link>
    </>
  );
}
