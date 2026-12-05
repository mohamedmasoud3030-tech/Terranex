import { z } from 'zod';
import type { ActionState } from '@/features/auth/actions';

/**
 * The demo showcase: a farm a client can be shown before the owner's real
 * data exists.
 *
 * Two rules make it safe to keep in the product:
 *
 * 1. It never touches a real farm. Everything it writes lives in its own
 *    project, whose internal reference starts with `DEMO`, so the existing
 *    demo banner marks every screen it reaches.
 * 2. Nothing it writes is deleted. The farm records are an audit trail, so
 *    "مسح" cancels the open demo bookings and hides the demo farm from the
 *    application; the rows stay where the product's immutability rules put
 *    them. The screen goes back to empty, the ledger stays honest.
 */

export const DEMO_PROJECT_REFERENCE = 'DEMO-SHOWCASE';
export const DEMO_PROJECT_NAME = 'مزرعة العرض (بيانات تجريبية)';
export const DEMO_HERD_NAME = 'قطيع أغنام العرض';
export const DEMO_HERD_REFERENCE = 'DEMO-HERD';
export const DEMO_COHORT_REFERENCE = 'DEMO-BATCH-01';
export const DEMO_SPECIES = 'SHEEP' as const;
export const DEMO_HEADCOUNT = 3;
export const DEMO_ANIMAL_NUMBERS = ['101', '102', '103'] as const;
export const DEMO_CLEAR_REASON = 'مسح بيانات العرض التجريبي';

export const DEMO_BOOKINGS = [
  { customerName: 'عميل تجريبي — ربع', portion: 'QUARTER', price: '1500', deposit: '200' },
  { customerName: 'عميل تجريبي — نص', portion: 'HALF', price: '3000', deposit: '500' },
] as const;

/** Copy for the two states of the card. Kept here so both screens say the same thing. */
export const DEMO_COPY = {
  fillTitle: 'عرض سريع لعميل',
  fillBody: 'بيانات جاهزة للعرض: مزرعة، دفعة، 3 حيوانات بأرقام، وحجزين. تقدر تمسحها بعد كده.',
  fillButton: 'املأ بيانات تجريبية',
  clearTitle: 'دي بيانات تجريبية',
  clearBody: 'اللي على الشاشة عرض للعميل مش حسابات حقيقية. لو خلصت، امسحها من الشاشة.',
  clearButton: 'امسح بيانات العرض',
  filled: 'البيانات التجريبية جاهزة.',
  cleared: 'اتمسحت من الشاشة. السجلات فضلت محفوظة في النظام.',
} as const;

/** A project is a demo project when its reference carries the DEMO prefix the banner keys on. */
export function isDemoProjectReference(reference: string | null | undefined): boolean {
  return Boolean(reference?.startsWith('DEMO'));
}

/** Drops a cleared demo farm from a project list. Pure, so both the screens and the tests share it. */
export function withoutHiddenDemo<T extends { id: string }>(projects: readonly T[], hiddenId: string | null): T[] {
  return hiddenId ? projects.filter((project) => project.id !== hiddenId) : [...projects];
}

/** Cookie that hides a demo farm from the application once the owner clears it. */
export const DEMO_HIDDEN_COOKIE = 'terranex_demo_hidden';

/** Action state with the one line the card shows after a press. */
export type DemoState = ActionState & { message?: string };

const uuid = z.string().uuid('حدّث الصفحة وأعد المحاولة');

export const demoFillSchema = z.object({
  organizationId: uuid,
  nonce: z.string().trim().min(8, 'حدّث الصفحة وأعد المحاولة').max(80),
});

export const demoClearSchema = z.object({
  organizationId: uuid,
  projectId: uuid,
});

/** What the fill button will create, in order, for the confirmation line. */
export const DEMO_PLAN = [
  { id: 'farm', label: 'مزرعة العرض' },
  { id: 'batch', label: 'دفعة 3 رؤوس' },
  { id: 'animals', label: '3 حيوانات بأرقام 101 و102 و103' },
  { id: 'bookings', label: 'حجزين بعربون' },
] as const;
