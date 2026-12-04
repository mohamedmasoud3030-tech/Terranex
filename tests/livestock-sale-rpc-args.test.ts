import { describe, expect, it } from 'vitest';
import {
  costAttributionReversalRpcArguments,
  saleApprovalRpcArguments,
  saleCollectionRpcArguments,
  saleRecognitionRpcArguments,
} from '../src/features/livestock/rpc';

const base = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  projectId: '22222222-2222-4222-8222-222222222222',
  idempotencyKey: 'key-12345678',
};

describe('livestock sale commands match the database signatures', () => {
  it('sends no project argument to commands keyed by organization and record id', () => {
    const calls = [
      saleApprovalRpcArguments({ ...base, saleId: base.projectId }),
      saleRecognitionRpcArguments({
        ...base,
        saleId: base.projectId,
        controlTransferDate: '2026-12-04',
        evidenceReference: 'ref-1',
      }),
      saleCollectionRpcArguments({
        ...base,
        recognitionId: base.projectId,
        cashAccountId: base.projectId,
        amount: '10',
        currency: 'EGP',
        collectionDate: '2026-12-04',
        evidenceReference: 'ref-1',
      } as never),
      costAttributionReversalRpcArguments({
        ...base,
        attributionId: base.projectId,
        reason: 'reason text',
        evidenceReference: 'ref-1',
      } as never),
    ];
    for (const args of calls) {
      expect(args).not.toHaveProperty('p_project_id');
      expect(args).toHaveProperty('p_organization_id', base.organizationId);
      expect(args).toHaveProperty('p_idempotency_key', base.idempotencyKey);
    }
  });
});
