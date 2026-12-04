import { z } from 'zod';
import { PARTY_ROLES } from './roles';

const uuid = z.string().uuid('معرّف غير صالح');
const idempotencyKey = z.string().trim().min(8, 'مفتاح العملية غير صالح').max(120, 'مفتاح العملية طويل جدًا');
const legalName = z.string().trim().min(2, 'اسم الطرف مطلوب').max(160, 'اسم الطرف طويل جدًا');
const partyType = z.enum(['PERSON', 'ORGANIZATION']);
const roles = z.array(z.enum(PARTY_ROLES)).min(1, 'اختر دورًا واحدًا على الأقل');

export const partyCreateSchema = z.object({
  organizationId: uuid,
  legalName,
  partyType,
  roles,
  idempotencyKey,
});

export const partyUpdateSchema = z.object({
  organizationId: uuid,
  partyId: uuid,
  legalName,
  partyType,
  roles,
});
