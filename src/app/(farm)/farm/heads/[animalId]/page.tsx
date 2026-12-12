import { HeadScreen } from '@/features/farm/head-screen';

export const dynamic = 'force-dynamic';

/** ملف الرأس: الوزن والسجل والربح. */
export default async function FarmHeadPage({ params }: Readonly<{ params: Promise<{ animalId: string }> }>) {
  const { animalId } = await params;
  return <HeadScreen animalId={animalId} />;
}
