'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import shell from '@/features/farm/farm-shell.module.css';

/**
 * The header's single add-head action.
 *
 * Inside a barn it carries that barn, so the form opens with the barn already
 * chosen and saving returns to the same barn. Anywhere else it opens the form
 * with no barn picked.
 */
export function AddHeadLink() {
  const pathname = usePathname();
  const barnId = /^\/farm\/barns\/([^/]+)/.exec(pathname ?? '')?.[1];
  const href = barnId ? `/farm?form=animal&barn=${encodeURIComponent(barnId)}` : '/farm?form=animal';
  return (
    <Link className={shell.addButton} href={href}>
      + إضافة رأس
    </Link>
  );
}
