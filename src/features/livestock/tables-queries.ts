// Read-only loaders for the farm tables and charts screen.
//
// Every figure on that screen, row values, totals and chart points, comes from
// a database read model (see migration 20261211000000). Nothing here adds,
// divides or averages: totals are rows the database already summed.

import { createClient } from '@/shared/supabase/server';
import { throwOperatorQuery } from '@/shared/supabase/errors';

export type AnimalCostRow = { animal_id: string; head_cost_minor_units: string | null };
export type AnimalTotalsRow = {
  total_animals: number;
  active_animals: number;
  sold_animals: number;
  slaughtered_animals: number;
  dead_animals: number;
};
export type BookingTotalsRow = {
  currency: string;
  booking_count: number;
  deposit_minor_units: string;
  delivered_total_minor_units: string;
  delivered_remaining_minor_units: string;
};
export type PartnerRow = {
  partner_id: string;
  legal_name: string;
  currency: string;
  paid_in_minor_units: string;
  drawn_minor_units: string;
  share_minor_units: string | null;
};
export type PartnerTotalsRow = {
  currency: string;
  partner_count: number;
  paid_in_minor_units: string;
  drawn_minor_units: string;
  share_minor_units: string;
};
export type ExpenseCategoryRow = {
  cost_category: string;
  currency: string;
  amount_minor_units: string;
  entry_count: number;
};
export type ExpenseTotalsRow = { currency: string; total_minor_units: string; entry_count: number };
export type HeadWeightPoint = { cohort_reference: string; effective_at: string; head_weight_kg: string };
export type HeadCostPriceRow = {
  cohort_reference: string;
  currency: string;
  head_cost_minor_units: string;
  sale_price_minor_units: string;
};
export type BatchMoneyRow = {
  cohort_reference: string;
  currency: string;
  revenue_recognized_minor_units: string;
  expenses_minor_units: string;
};

type Options = { currency?: string; order?: { column: string; ascending: boolean }; limit?: number };

async function rows<T>(view: string, columns: string, projectId: string, options: Options = {}): Promise<T[]> {
  const client = await createClient();
  let query = client.from(view).select(columns).eq('project_id', projectId);
  if (options.currency) query = query.eq('currency', options.currency);
  if (options.order) query = query.order(options.order.column, { ascending: options.order.ascending });
  if (options.limit) query = query.limit(options.limit);
  const { data, error } = await query;
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as T[];
}

export const getAnimalCosts = (projectId: string) =>
  rows<AnimalCostRow>('livestock_animal_cost_read', 'animal_id,head_cost_minor_units', projectId, { limit: 1000 });

export async function getAnimalTotals(projectId: string): Promise<AnimalTotalsRow | null> {
  const list = await rows<AnimalTotalsRow>(
    'livestock_animal_totals_read',
    'total_animals,active_animals,sold_animals,slaughtered_animals,dead_animals',
    projectId,
  );
  return list[0] ?? null;
}

export async function getBookingTotals(projectId: string, currency: string): Promise<BookingTotalsRow | null> {
  const list = await rows<BookingTotalsRow>(
    'livestock_booking_totals_read',
    'currency,booking_count,deposit_minor_units,delivered_total_minor_units,delivered_remaining_minor_units',
    projectId,
    { currency },
  );
  return list[0] ?? null;
}

export const getPartners = (projectId: string, currency: string) =>
  rows<PartnerRow>(
    'livestock_batch_partners_read',
    'partner_id,legal_name,currency,paid_in_minor_units,drawn_minor_units,share_minor_units',
    projectId,
    { currency, order: { column: 'legal_name', ascending: true }, limit: 100 },
  );

export async function getPartnerTotals(projectId: string, currency: string): Promise<PartnerTotalsRow | null> {
  const list = await rows<PartnerTotalsRow>(
    'livestock_partner_totals_read',
    'currency,partner_count,paid_in_minor_units,drawn_minor_units,share_minor_units',
    projectId,
    { currency },
  );
  return list[0] ?? null;
}

export const getExpenseCategories = (projectId: string, currency: string) =>
  rows<ExpenseCategoryRow>(
    'livestock_expense_by_category_read',
    'cost_category,currency,amount_minor_units,entry_count',
    projectId,
    { currency },
  );

export async function getExpenseTotals(projectId: string, currency: string): Promise<ExpenseTotalsRow | null> {
  const list = await rows<ExpenseTotalsRow>(
    'livestock_expense_totals_read',
    'currency,total_minor_units,entry_count',
    projectId,
    { currency },
  );
  return list[0] ?? null;
}

/** Newest six weighings, returned oldest first for the line. */
export async function getHeadWeightSeries(projectId: string): Promise<HeadWeightPoint[]> {
  const list = await rows<HeadWeightPoint>(
    'livestock_head_weight_series_read',
    'cohort_reference,effective_at,head_weight_kg',
    projectId,
    { order: { column: 'effective_at', ascending: false }, limit: 6 },
  );
  return [...list].reverse();
}

export const getHeadCostVsPrice = (projectId: string, currency: string) =>
  rows<HeadCostPriceRow>(
    'livestock_head_cost_vs_price_read',
    'cohort_reference,currency,head_cost_minor_units,sale_price_minor_units',
    projectId,
    { currency, limit: 4 },
  );

export const getBatchRevenueVsExpenses = (projectId: string, currency: string) =>
  rows<BatchMoneyRow>(
    'livestock_batch_money_read',
    'cohort_reference,currency,revenue_recognized_minor_units,expenses_minor_units',
    projectId,
    { currency, limit: 4 },
  );
