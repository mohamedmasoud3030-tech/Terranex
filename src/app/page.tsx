import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

/** The site is the farm app: the root opens it. */
export default function RootPage() {
  redirect('/farm');
}
