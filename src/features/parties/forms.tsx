'use client';

import { useActionState, useMemo } from 'react';
import { commandIdempotencyKey } from '@/shared/idempotency';
import { PARTY_TYPE_LABEL } from '@/shared/labels';
import { Field, FormActions, FormError } from '@/shared/ui/form';
import { createPartyWithRoles, updatePartyDetails } from './actions';
import { PARTY_ROLES, PARTY_ROLE_HINT, PARTY_ROLE_LABEL } from './roles';

/**
 * Role checkboxes. A party is classified by every role that is true of it, so
 * a feed merchant that also hauls is one party with two roles — the same
 * model the database keeps.
 */
function RoleChecks({ selected }: { selected: readonly string[] }) {
  return (
    <fieldset className="stack">
      <legend>دوره معك</legend>
      <div className="form-grid">
        {PARTY_ROLES.map((role) => (
          <label key={role}>
            <input type="checkbox" name="roles" value={role} defaultChecked={selected.includes(role)} />
            <span className="ms-2">{PARTY_ROLE_LABEL[role]}</span>
            <small className="muted"> — {PARTY_ROLE_HINT[role]}</small>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function KindSelect({ defaultValue }: { defaultValue?: 'PERSON' | 'ORGANIZATION' }) {
  return (
    <Field label="النوع" hint="الفرد يُسجَّل باسمه، والشركة أو الجهة باسمها التجاري.">
      <select name="partyType" required defaultValue={defaultValue ?? 'PERSON'}>
        {(['PERSON', 'ORGANIZATION'] as const).map((value) => (
          <option key={value} value={value}>{PARTY_TYPE_LABEL[value]}</option>
        ))}
      </select>
    </Field>
  );
}

export function PartyCreateForm({
  organizationId,
  commandNonce,
}: {
  organizationId: string;
  commandNonce: string;
}) {
  const [state, action, pending] = useActionState(createPartyWithRoles, { successCount: 0 });
  const idempotencyKey = useMemo(
    () => commandIdempotencyKey('party-create', commandNonce, state.successCount ?? 0),
    [commandNonce, state.successCount],
  );

  return (
    <form action={action} className="stack">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <Field label="الاسم" hint="الاسم كما تكتبه في الدفاتر: شخص أو شركة.">
        <input name="legalName" required minLength={2} maxLength={160} placeholder="مثال: شركة أعلاف النيل" />
      </Field>
      <KindSelect />
      <RoleChecks selected={[]} />
      <FormError error={state.error} />
      {!state.error && (state.successCount ?? 0) > 0 ? (
        <p className="muted" role="status">تم حفظ الطرف. أضف غيره أو افتحه من القائمة.</p>
      ) : null}
      <FormActions note="الطرف المحفوظ يظهر في القائمة ويمكن ربطه بمشتريات أو مبيعات من صفحات المشروع.">
        <button type="submit" disabled={pending}>
          {pending ? 'جارٍ الحفظ…' : 'حفظ الطرف'}
        </button>
      </FormActions>
    </form>
  );
}

export function PartyEditForm({
  organizationId,
  partyId,
  legalName,
  partyType,
  roles,
}: {
  organizationId: string;
  partyId: string;
  legalName: string;
  partyType: 'PERSON' | 'ORGANIZATION';
  roles: readonly string[];
}) {
  const [state, action, pending] = useActionState(updatePartyDetails, { successCount: 0 });

  return (
    <form action={action} className="stack">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="partyId" value={partyId} />
      <Field label="الاسم">
        <input name="legalName" required minLength={2} maxLength={160} defaultValue={legalName} />
      </Field>
      <KindSelect defaultValue={partyType} />
      <RoleChecks selected={roles} />
      <FormError error={state.error} />
      {!state.error && (state.successCount ?? 0) > 0 ? (
        <p className="muted" role="status">تم حفظ التعديلات.</p>
      ) : null}
      <FormActions note="تغيير الاسم أو الدور لا يمس أي معاملة أو رصيد مسجّل باسم الطرف.">
        <button type="submit" disabled={pending}>
          {pending ? 'جارٍ الحفظ…' : 'حفظ التعديلات'}
        </button>
      </FormActions>
    </form>
  );
}
