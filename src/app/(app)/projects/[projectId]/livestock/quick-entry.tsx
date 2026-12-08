import { guidedToday } from '@/features/livestock/guided-setup';
import { newCommandNonce } from '@/features/livestock/idempotency';
import { listQuickEntryHeads } from '@/features/livestock/quick-entry-queries';
import { QuickEntryFab } from './quick-entry-fab';

/**
 * Quick entry for the farm screens.
 *
 * It reads only what the sheet can actually record today, so the button costs
 * one narrow query per farm page. The other events stay one tap away on the
 * screens that own them — the sheet links there instead of half-building them.
 */
export async function QuickEntry({ organizationId, projectId }: Readonly<{
  organizationId: string;
  projectId: string;
}>) {
  const heads = await listQuickEntryHeads(projectId);
  const base = `/projects/${projectId}/livestock`;
  return <QuickEntryFab
    organizationId={organizationId}
    projectId={projectId}
    today={guidedToday()}
    commandNonce={newCommandNonce()}
    heads={heads}
    links={[
      { href: `${base}/operations#health`, label: 'واقعة صحية أو تطعيم من شاشة التشغيل' },
      { href: `${base}/animals`, label: 'نفوق أو خروج رأس من شاشة الحيوانات' },
      { href: `${base}/animals#pens`, label: 'عزل أو نقل بين حوشات من شاشة الحيوانات' },
      { href: `${base}/inventory`, label: 'استهلاك علف من المخزن' },
    ]}
  />;
}
