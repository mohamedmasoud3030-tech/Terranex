import { BarnScreen } from '@/features/farm/barn-screen';

export const dynamic = 'force-dynamic';

/** رؤوس العنبر ككروت. */
export default async function FarmBarnPage({ params }: Readonly<{ params: Promise<{ barnId: string }> }>) {
  const { barnId } = await params;
  return <BarnScreen barnId={barnId} />;
}
