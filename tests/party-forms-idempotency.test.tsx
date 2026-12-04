// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

import { createPartyWithRoles } from '@/features/parties/actions';
import { commandFailureState, commandSuccessState } from '@/shared/idempotency';
import { PartyCreateForm } from '@/features/parties/forms';

vi.mock('@/features/parties/actions', () => ({
  createPartyWithRoles: vi.fn(),
  updatePartyDetails: vi.fn(),
}));

const organizationId = '00000000-0000-4000-8000-000000000001';
const serverNonce = '11111111-2222-4333-8444-666666666666';

function currentKey(container: HTMLElement): string {
  return container.querySelector<HTMLInputElement>('input[name="idempotencyKey"]')?.value ?? '';
}

async function submitAndSettle(container: HTMLElement) {
  const form = container.querySelector('form');
  if (!form) throw new Error('form not found');
  fireEvent.submit(form);
  await waitFor(() => {
    const button = container.querySelector<HTMLButtonElement>('button[type="submit"], button:not([type])');
    expect(button?.disabled ?? false).toBe(false);
  });
}

describe('party create form idempotency lifecycle', () => {
  beforeEach(() => {
    vi.mocked(createPartyWithRoles).mockReset();
  });

  afterEach(() => cleanup());

  it('keeps the key on failure and rotates it only after confirmed success', async () => {
    vi.mocked(createPartyWithRoles)
      .mockImplementationOnce(async (prev) => commandFailureState(prev ?? {}, 'تعذر حفظ الطرف.'))
      .mockImplementationOnce(async (prev) => commandSuccessState(prev ?? {}));

    const { container } = render(
      <PartyCreateForm organizationId={organizationId} commandNonce={serverNonce} />,
    );
    const first = currentKey(container);
    expect(first).toBe(`party-create-${serverNonce}-0`);

    await submitAndSettle(container);
    expect(currentKey(container)).toBe(first);
    expect(container.textContent).toContain('تعذر حفظ الطرف.');

    await submitAndSettle(container);
    expect(currentKey(container)).toBe(`party-create-${serverNonce}-1`);
  });

  it('offers every role the database accepts, and no free-text role', () => {
    const { container } = render(
      <PartyCreateForm organizationId={organizationId} commandNonce={serverNonce} />,
    );
    const values = [...container.querySelectorAll<HTMLInputElement>('input[name="roles"]')].map((input) => input.value);
    expect(values).toEqual(['SUPPLIER', 'CUSTOMER', 'VET', 'TRANSPORTER', 'OTHER']);
    expect(container.querySelector('input[name="legalName"]')).not.toBeNull();
    expect(container.querySelector('select[name="partyType"]')).not.toBeNull();
  });
});
