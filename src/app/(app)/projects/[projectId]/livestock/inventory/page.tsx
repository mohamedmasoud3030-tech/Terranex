import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Banner, EmptyState, Section, Stat, StatGrid, StatusBadge } from '@/shared/ui';
import { getCurrentMembership } from '@/features/finance/queries';
import { getProject } from '@/features/projects/queries';
import { ForbiddenCard, WorkspaceChrome } from '@/features/workspace/chrome';
import { newCommandNonce } from '@/features/livestock/idempotency';
import { formatMinorUnits } from '@/shared/money';
import { getInventoryItems, getInventoryMovements } from '@/features/livestock/inventory-queries';
import { coverageText, formatQuantity, inventoryAlerts, type InventoryItemRow } from '@/features/livestock/inventory';
import {
  INVENTORY_KIND_LABEL,
  INVENTORY_MOVEMENT_LABEL,
  INVENTORY_STATUS_LABEL,
  INVENTORY_STATUS_TONE,
  INVENTORY_UNIT_LABEL,
} from '@/features/livestock/inventory-labels';
import { AdjustForm, CreateItemForm, PurchaseForm, ReorderForm } from './forms';

export const dynamic = 'force-dynamic';

const dateTime = (value: string) => new Date(value).toLocaleString('ar-EG');

function ItemCard({ row, context }: Readonly<{
  row: InventoryItemRow;
  context: { organizationId: string; projectId: string; openedAt: string };
}>) {
  const unit = INVENTORY_UNIT_LABEL[row.unit];
  return <li className="animals-booking inventory-item">
    <div className="animals-booking-head">
      <strong>{row.name}</strong>
      <StatusBadge tone={INVENTORY_STATUS_TONE[row.stock_status]}>{INVENTORY_STATUS_LABEL[row.stock_status]}</StatusBadge>
    </div>
    <p className="inventory-balance"><b>{formatQuantity(row.balance)} {unit}</b> <span className="muted">رصيد حالي</span></p>
    <p className="muted">{INVENTORY_KIND_LABEL[row.kind]} · {coverageText(row)}</p>
    <p className="muted">
      آخر سعر {formatMinorUnits(BigInt(row.unit_price_minor_units), row.currency)} للـ{unit}
      {row.supplier_name ? ` · ${row.supplier_name}` : ''}
      {Number(row.reorder_level) > 0 ? ` · إعادة الطلب عند ${formatQuantity(row.reorder_level)}` : ''}
    </p>
    {row.stock_value_minor_units !== null
      ? <p className="muted">قيمة الرصيد {formatMinorUnits(BigInt(row.stock_value_minor_units), row.currency)}</p>
      : null}
    <div className="inventory-actions">
      <Link className="button" href={`/projects/${context.projectId}/livestock/inventory/issue?item=${row.item_id}`}>اصرف</Link>
    </div>
    <details className="animals-new">
      <summary>وارد جديد</summary>
      <PurchaseForm {...context} commandNonce={newCommandNonce()} itemId={row.item_id} unitLabel={unit} supplier={row.supplier_name} />
    </details>
    <details className="animals-new">
      <summary>حد إعادة الطلب</summary>
      <ReorderForm {...context} commandNonce={newCommandNonce()} itemId={row.item_id} current={row.reorder_level} />
    </details>
    <details className="animals-new">
      <summary>تسوية (تالف أو عجز)</summary>
      <AdjustForm {...context} commandNonce={newCommandNonce()} itemId={row.item_id} unitLabel={unit} />
    </details>
  </li>;
}

export default async function LivestockInventoryPage({ params }: Readonly<{ params: Promise<{ projectId: string }> }>) {
  const { projectId } = await params;
  const project = await getProject(projectId);
  if (project?.sector !== 'LIVESTOCK') notFound();
  const [membership, items, movements] = await Promise.all([
    getCurrentMembership(project.organization_id),
    getInventoryItems(projectId),
    getInventoryMovements(projectId),
  ]);
  if (!membership) {
    return <ForbiddenCard projectId={projectId} message="لا تسمح عضويتك الحالية بقراءة مخزون الأعلاف والأدوية." />;
  }
  const context = { organizationId: project.organization_id, projectId, openedAt: new Date().toISOString() };
  const alerts = inventoryAlerts(items);
  const lowCount = items.filter((item) => item.stock_status !== 'OK').length;
  const stockValue = items.reduce((total, item) => total + BigInt(item.stock_value_minor_units ?? '0'), 0n);

  return <section className="stack animals-page inventory-page">
    <WorkspaceChrome projectId={projectId} active="livestock-animals" sector="LIVESTOCK"
      title="مخزون الأعلاف والأدوية" subtitle={project.name}
      internalReference={project.internal_reference} lifecycleState={project.lifecycle_state} />
    <StatGrid label="ملخص المخزون" density="compact">
      <Stat label="عدد الأصناف" value={items.length} />
      <Stat label="قرّبت تخلص أو خلصت" value={lowCount} tone={lowCount > 0 ? 'negative' : 'neutral'} />
      <Stat label="قيمة المخزون" value={items.length === 0 ? '-' : formatMinorUnits(stockValue, project.reporting_currency)} />
    </StatGrid>
    {alerts.map((alert) => <Banner key={alert.itemId} tone={alert.tone === 'danger' ? 'danger' : 'warning'} role="alert">
      {alert.message}
    </Banner>)}
    <p>
      <Link className="button animals-big-button" href={`/projects/${projectId}/livestock/inventory/issue`}>صرف سريع</Link>
    </p>
    <Section id="items" title="الأصناف" description="الرصيد محسوب من الوارد والمصروف، مش مكتوب بإيدك.">
      <div className="stack-lg">
        {items.length === 0
          ? <EmptyState compact title="لسه مفيش أصناف" description="ضيف أول صنف (علف، علف مركز، دواء أو تحصين) وبعدها سجّل الوارد." />
          : <ul className="animals-booking-list">
              {items.map((row) => <ItemCard key={row.item_id} row={row} context={context} />)}
            </ul>}
        <details className="animals-new" open={items.length === 0}>
          <summary>صنف جديد</summary>
          <CreateItemForm {...context} commandNonce={newCommandNonce()} />
        </details>
      </div>
    </Section>
    <Section id="movements" title="آخر الحركات" description="وارد وصرف وتسويات. الحركة لا تتعدّل، والتصحيح بحركة جديدة.">
      {movements.length === 0 ? <EmptyState compact title="لسه مفيش حركات" /> : <ul className="animals-booking-list">
        {movements.map((move) => <li key={move.id} className="animals-booking">
          <div className="animals-booking-head">
            <strong>{move.item_name}</strong>
            <span className="muted">{INVENTORY_MOVEMENT_LABEL[move.movement_kind]}</span>
          </div>
          <p>
            {move.movement_kind === 'PURCHASE' ? '+' : '-'}{formatQuantity(move.quantity)} {INVENTORY_UNIT_LABEL[move.unit]}
            {' · '}{formatMinorUnits(BigInt(move.value_minor_units), move.currency)}
          </p>
          <p className="muted">
            {dateTime(move.effective_at)}
            {move.cohort_reference ? ` · الدفعة ${move.cohort_reference}` : ''}
            {move.animal_number ? ` · رأس ${move.animal_number}` : ''}
            {move.supplier_name ? ` · ${move.supplier_name}` : ''}
            {move.note ? ` · ${move.note}` : ''}
          </p>
        </li>)}
      </ul>}
    </Section>
  </section>;
}
