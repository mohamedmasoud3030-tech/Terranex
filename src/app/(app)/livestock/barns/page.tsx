import Link from 'next/link';
import { EmptyState, PageHeader, Section, Stat, StatGrid } from '@/shared/ui';
import { getBarnContext } from '@/features/livestock/barns-data';
import { getPenHeads, getPens } from '@/features/livestock/pens-queries';

export const dynamic = 'force-dynamic';

/**
 * المستوى الأول: كارت لكل عنبر، مكتوب عليه اسمه وعدد الرؤوس اللي جوّه.
 * العدد هو الرؤوس المسجلة بأرقامها في العنبر، مش عدد الدفعة.
 */
export default async function BarnsPage() {
  const context = await getBarnContext();
  if (!context.projectId) {
    return (
      <EmptyState
        title="مفيش مشروع تربية مسجل"
        description="العنابر بتظهر جوه مشروع التربية. اعمل مشروع تربية الأول وبعدها سجّل رؤوسك."
        action={<Link className="button" href="/projects">فتح المشاريع</Link>}
      />
    );
  }

  const [pens, heads] = await Promise.all([getPens(context.projectId), getPenHeads(context.projectId)]);
  const registeredHeads = heads.length;

  return (
    <section className="stack-lg">
      <PageHeader
        eyebrow={context.organizationName}
        title="العنابر"
        description="كل عنبر بكارت: اسمه وعدد الرؤوس اللي جوّه. اضغط على الكارت تشوف أرقام الرؤوس وسجل الحركة بتاع العنبر."
        backHref="/livestock"
        backLabel="لوحة المزرعة"
      />
      <StatGrid label="ملخص العنابر">
        <Stat label="عنابر" value={pens.length} />
        <Stat
          label="رؤوس مسجلة بأرقامها"
          value={registeredHeads}
          hint={registeredHeads === 0 ? 'العدد ده للرؤوس اللي اتسجلت برقم كل واحد، مش عدد الدفعة.' : undefined}
        />
      </StatGrid>

      {pens.length === 0 ? (
        <EmptyState
          title="مفيش عنابر مسجلة"
          description="العنبر بيظهر هنا لما يتعمل في المشروع وتتسجل فيه رؤوس بأرقامها. من غير رؤوس مسجلة مفيش عدد يتحسب."
          action={<Link className="button" href={`/projects/${context.projectId}/livestock/animals`}>فتح حيوانات المشروع</Link>}
        />
      ) : (
        <Section
          title="كل العنابر"
          description={`${pens.length} عنبر. العدد على الكارت هو الرؤوس المسجلة بأرقامها جوّه العنبر دلوقتي.`}
        >
          <StatGrid label="كروت العنابر">
            {pens.map((pen) => (
              <Stat
                key={pen.pen_id}
                label={pen.name}
                value={`${pen.heads} رأس`}
                hint={pen.capacity_heads ? `السعة ${pen.capacity_heads} رأس` : undefined}
                href={`/livestock/barns/${pen.pen_id}`}
              />
            ))}
          </StatGrid>
        </Section>
      )}
    </section>
  );
}
