import Link from 'next/link';
import { getActiveOrganization } from '@/features/organizations/context';
import {
  getCustomerInvoiceUsage,
  getObligationUsage,
  getParticipantUsage,
  getParties,
  getPartyRoles,
} from '@/features/parties/queries';
import { buildPartyDirectory, partyRolesAr, type PartyDirectoryRow } from '@/features/parties/directory';
import {
  PARTY_ROLES,
  PARTY_ROLE_LABEL,
  countPartiesByRole,
  isPartyRole,
} from '@/features/parties/roles';
import { PartyCreateForm } from '@/features/parties/forms';
import { PlainIntro } from '@/features/plain-language/plain-intro';
import { newCommandNonce } from '@/shared/idempotency';
import { PARTY_TYPE_LABEL } from '@/shared/labels';
import { formatMinorUnits } from '@/shared/money';
import { EmptyState, PageHeader, Section, Stat, StatGrid, StatusBadge } from '@/shared/ui';
import { CompactTabs } from '@/shared/ui/compact-tabs';
import { RowLimit, ShowAllRows } from '@/shared/ui/show-all-rows';
import { Field, FormActions } from '@/shared/ui/form';

export const dynamic = 'force-dynamic';

/** Search matches the name as typed, and the Arabic label of a recorded role. */
function matchesQuery(row: PartyDirectoryRow, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === '') return true;
  const haystack = [
    row.legalName,
    PARTY_TYPE_LABEL[row.partyType],
    ...row.roles.map((role) => (isPartyRole(role) ? PARTY_ROLE_LABEL[role] : role)),
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(needle);
}

function PartyRow({ row }: { row: PartyDirectoryRow }) {
  const outstanding = Object.entries(row.outstandingByCurrency);
  return (
    <tr>
      <td data-label="الطرف">
        <Link href={`/parties/${row.id}`}><strong>{row.legalName}</strong></Link>
        <br />
        <small className="muted">{PARTY_TYPE_LABEL[row.partyType]}</small>
      </td>
      <td data-label="تصنيفه">
        {row.roles.length > 0 ? (
          <span className="row-wrap">
            {row.roles.map((role) => (
              <StatusBadge key={role} tone="neutral">{PARTY_ROLE_LABEL[isPartyRole(role) ? role : 'OTHER']}</StatusBadge>
            ))}
          </span>
        ) : <span className="muted">بلا تصنيف</span>}
      </td>
      <td data-label="أدواره في المال">{partyRolesAr(row)}</td>
      <td className="num" data-label="التزامات مفتوحة عليه">
        {outstanding.length > 0
          ? outstanding.map(([currency, total]) => (
              <div key={currency}>{formatMinorUnits(total, currency)}</div>
            ))
          : <span className="muted">—</span>}
      </td>
    </tr>
  );
}

/**
 * Party directory for the livestock edition: everyone the operation deals with
 * — feed and medicine suppliers, buyers, the vet, the transporter — with the
 * operator's own classification on each one, and each party's financial role
 * facts read from the model that owns them.
 */
export default async function PartiesPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string; role?: string }>;
}) {
  const { organization: org } = await getActiveOrganization();
  if (!org) {
    return (
      <EmptyState
        title="لنبدأ بإنشاء منظمتك"
        description="دليل الأطراف يعرض من تتعامل معهم منظمتك، فأنشئ المنظمة أولًا."
        action={<Link className="button" href="/onboarding">إنشاء منظمة</Link>}
      />
    );
  }

  const params = (await searchParams) ?? {};
  const query = (params.q ?? '').trim();
  const activeRole = params.role && isPartyRole(params.role) ? params.role : null;

  const [parties, roles, participants, obligations, customerInvoices] = await Promise.all([
    getParties(org.id),
    getPartyRoles(org.id),
    getParticipantUsage(org.id),
    getObligationUsage(org.id),
    getCustomerInvoiceUsage(org.id),
  ]);
  const rows = buildPartyDirectory(parties, participants, obligations, customerInvoices, roles);
  const counts = countPartiesByRole(rows);
  const unclassified = rows.filter((row) => row.roles.length === 0).length;

  const searched = rows.filter((row) => matchesQuery(row, query));
  const visible = activeRole ? searched.filter((row) => row.roles.includes(activeRole)) : searched;

  const roleFilterHref = (role: string | null) => {
    const search = new URLSearchParams();
    if (query) search.set('q', query);
    if (role) search.set('role', role);
    const suffix = search.toString();
    return suffix ? `/parties?${suffix}` : '/parties';
  };

  return (
    <section className="stack-lg">
      <PlainIntro page="parties" />
      <PageHeader
        eyebrow={org.name}
        title="الأطراف"
        description="كل شخص أو جهة تتعامل معها: من يبيع لك الأعلاف والأدوية، الطبيب البيطري، الناقل، ومن يشتري منك. صنّف كل طرف مرة واحدة، وسترى معاملاته معك من صفحته."
      />

      <StatGrid label="ملخص الأطراف" density="compact">
        <Stat
          label="إجمالي الأطراف"
          value={rows.length}
          hint={rows.length === 0 ? 'لم يُضف أي طرف بعد' : unclassified > 0 ? `${unclassified} بلا تصنيف` : 'كلهم مصنّفون'}
        />
        {counts.filter((entry) => entry.count > 0).map((entry) => (
          <Stat
            key={entry.role}
            label={PARTY_ROLE_LABEL[entry.role]}
            value={entry.count}
            href={roleFilterHref(entry.role)}
          />
        ))}
      </StatGrid>

      <CompactTabs
        label="أقسام الأطراف"
        items={[
          { href: '#directory', label: 'دليل الأطراف' },
          { href: '#add-party', label: 'إضافة طرف' },
        ]}
        panels={{
          '#directory': (
            <>
      <Section
              id="directory"
              title={`الأطراف المسجلون (${rows.length})`}
              description="اضغط اسم أي طرف لتفتح صفحته: تصنيفه ومعاملاته ومراكزه المفتوحة."
            >
              {rows.length === 0 ? (
                <EmptyState
                  title="لا أطراف بعد"
                  description="أضف أول طرف من النموذج بالأسفل: مورد أعلاف، طبيب بيطري، ناقل، أو عميل."
                  action={<a className="button" href="#add-party">إضافة طرف</a>}
                />
              ) : (
                <>
                  <nav className="tab-strip tab-strip-secondary" aria-label="تصفية حسب التصنيف">
                    <Link href={roleFilterHref(null)} aria-current={activeRole === null ? 'page' : undefined} className="tab">
                      كل التصنيفات ({searched.length})
                    </Link>
                    {PARTY_ROLES.map((role) => (
                      <Link
                        key={role}
                        href={roleFilterHref(role)}
                        aria-current={activeRole === role ? 'page' : undefined}
                        className="tab"
                      >
                        {PARTY_ROLE_LABEL[role]} ({searched.filter((row) => row.roles.includes(role)).length})
                      </Link>
                    ))}
                  </nav>

                  <form className="card filter-bar" method="get" role="search" aria-label="بحث الأطراف">
                    {activeRole ? <input type="hidden" name="role" value={activeRole} /> : null}
                    <Field label="ابحث بالاسم أو التصنيف">
                      <input name="q" defaultValue={query} maxLength={160} placeholder="مثال: أعلاف، أو د. أحمد" />
                    </Field>
                    <FormActions>
                      <button type="submit">بحث</button>
                      {query ? <a className="button secondary" href={roleFilterHref(activeRole)}>مسح البحث</a> : null}
                    </FormActions>
                  </form>

                  {visible.length === 0 ? (
                    <EmptyState
                      headingLevel={3}
                      title="لا نتائج مطابقة"
                      description={query ? `لا طرف في «${query}». جرّب اسمًا أقصر أو امسح البحث.` : 'لا طرف بهذا التصنيف بعد.'}
                      action={<a className="button secondary" href={roleFilterHref(null)}>عرض كل الأطراف</a>}
                    />
                  ) : (
                    <RowLimit limit={8}>
                      <div className="table-wrap">
                      <table className="table-stackable">
                        <caption className="sr-only">
                          الأطراف: الاسم والنوع والتصنيف وأدواره المالية والتزاماته المفتوحة
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col">الطرف</th>
                            <th scope="col">تصنيفه</th>
                            <th scope="col">أدواره في المال</th>
                            <th scope="col" className="num">التزامات مفتوحة عليه</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visible.map((row) => <PartyRow key={row.id} row={row} />)}
                        </tbody>
                      </table>
                      </div>
                      <ShowAllRows count={visible.length} limit={8} />
                    </RowLimit>
                  )}
                </>
              )}
            </Section>

            </>
          ),
          '#add-party': (
            <>
      <Section
              id="add-party"
              title="إضافة طرف"
              description="الاسم والدور يكفيان للبدء. لا يُنشئ هذا النموذج أي معاملة أو رصيد."
            >
              <PartyCreateForm organizationId={org.id} commandNonce={newCommandNonce()} />
            </Section>
            </>
          ),
        }}
      />
    </section>
  );
}
