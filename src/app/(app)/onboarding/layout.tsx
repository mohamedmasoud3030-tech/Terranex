import { redirect } from 'next/navigation';
import { isLivestockEdition } from '@/features/workspace/edition';

/** The livestock edition uses the 3-step guided setup instead of the 3-screen organization/project/intake path. */
export default function OnboardingLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  if (isLivestockEdition()) redirect('/setup');
  return children;
}
