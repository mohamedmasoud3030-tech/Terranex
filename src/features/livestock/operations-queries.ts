import { createClient } from '@/shared/supabase/server';
import { throwOperatorQuery } from '@/shared/supabase/errors';
import { manyRead as many } from './read-scope';


export type MedicineProductRead = {
  id: string; organization_id: string; project_id: string; product_reference: string;
  name: string; product_kind: string; active_ingredient: string | null;
  default_withdrawal_days: number; notes: string | null; created_at: string;
};
export type AnimalRead = {
  id: string; organization_id: string; project_id: string; cohort_id: string;
  cohort_reference: string; identifier_type: string; identifier_value: string;
  sex: string; birth_date: string | null; breed_descriptor: string | null;
  identified_at: string; evidence_reference: string | null; notes: string | null;
  identity_status: string; identification_quantity_effect: number; recorded_at: string;
};
export type HealthEventRead = {
  id: string; organization_id: string; project_id: string; cohort_id: string;
  cohort_reference: string; animal_id: string | null; animal_identifier: string | null;
  event_type: string; condition_classification: string | null; condition_name: string | null;
  medicine_product_id: string | null; product_reference: string | null; product_name: string | null;
  dose_quantity: string | null; dose_unit: string | null; administration_route: string | null;
  effective_at: string; practitioner_name: string; withdrawal_period_days: number | null;
  withdrawal_ends_at: string | null; withdrawal_status: 'NONE' | 'ACTIVE' | 'ENDED';
  evidence_reference: string | null; notes: string | null; recorded_at: string;
};
export type ReproductionEventRead = {
  id: string; organization_id: string; project_id: string; cohort_id: string;
  cohort_reference: string; subject_animal_id: string | null; subject_animal_identifier: string | null;
  event_type: string; subject_count: number; service_method: string | null;
  pregnancy_status: string | null; expected_birth_date: string | null;
  observed_live_birth_count: number | null; stillbirth_count: number | null;
  birth_quantity_effect: string | null; birth_quantity_event_id: string | null;
  offspring_cohort_id: string | null; offspring_cohort_reference: string | null;
  offspring_birth_event_id: string | null;
  affects_authoritative_quantity: boolean; weaned_count: number | null;
  dam_identifier: string | null; sire_identifier: string | null; effective_at: string;
  performed_by_name: string; evidence_reference: string | null; notes: string | null;
  recorded_at: string;
};
export type HealthDueItemRead = {
  id: string; organization_id: string; project_id: string; cohort_id: string;
  cohort_reference: string; animal_id: string | null; animal_identifier: string | null;
  due_kind: string; due_on: string; medicine_product_id: string | null;
  product_reference: string | null; product_name: string | null;
  source_health_event_id: string | null; basis_reference: string | null; notes: string | null;
  closure_id: string | null; closure_kind: string | null; closed_on: string | null;
  closed_by_name: string | null; closure_health_event_id: string | null;
  closure_evidence_reference: string | null; closure_notes: string | null;
  due_status: 'OVERDUE' | 'DUE_TODAY' | 'UPCOMING' | 'COMPLETED' | 'CANCELED';
  days_until_due: number; recorded_at: string;
};
export type FeedItemRead = {
  id: string; organization_id: string; project_id: string; item_reference: string;
  name: string; feed_category: string; issue_unit: 'KG' | 'LITER'; notes: string | null;
  created_at: string;
};
export type FeedIssueRead = {
  id: string; organization_id: string; project_id: string; cohort_id: string;
  cohort_reference: string; feed_item_id: string; item_reference: string;
  feed_item_name: string; feed_category: string; quantity: string; unit: string;
  effective_at: string; feeding_period_start: string | null; feeding_period_end: string | null;
  issued_by_name: string; evidence_reference: string | null; notes: string | null;
  recorded_at: string;
  unit_price_minor_units: number | null; issued_value_minor_units: number | null;
  currency: string | null; source_journal_line_id: string | null;
  cost_attribution_id: string | null; cost_attribution_active: boolean | null;
};
export type FcrMetricRead = {
  cohort_id: string; organization_id: string; project_id: string; cohort_reference: string;
  previous_weight_event_id: string | null; previous_weight_at: string | null;
  latest_weight_event_id: string | null; latest_weight_at: string | null;
  feed_quantity_kg: string | null; weight_gain_kg: string | null; fcr: string | null;
  metric_status: string;
};

export const getMedicineProducts = (projectId: string) => many<MedicineProductRead>(
  'livestock_medicine_products_read',
  'id,organization_id,project_id,product_reference,name,product_kind,active_ingredient,default_withdrawal_days,notes,created_at',
  projectId,
);
export const getIdentifiedAnimals = (projectId: string) => many<AnimalRead>(
  'livestock_animals_read',
  'id,organization_id,project_id,cohort_id,cohort_reference,identifier_type,identifier_value,sex,birth_date,breed_descriptor,identified_at,evidence_reference,notes,identity_status,identification_quantity_effect,recorded_at',
  projectId, 'identified_at',
);
export const getHealthEvents = (projectId: string) => many<HealthEventRead>(
  'livestock_health_events_read',
  'id,organization_id,project_id,cohort_id,cohort_reference,animal_id,animal_identifier,event_type,condition_classification,condition_name,medicine_product_id,product_reference,product_name,dose_quantity,dose_unit,administration_route,effective_at,practitioner_name,withdrawal_period_days,withdrawal_ends_at,withdrawal_status,evidence_reference,notes,recorded_at',
  projectId, 'effective_at',
);
export const getReproductionEvents = (projectId: string) => many<ReproductionEventRead>(
  'livestock_reproduction_events_read',
  'id,organization_id,project_id,cohort_id,cohort_reference,subject_animal_id,subject_animal_identifier,event_type,subject_count,service_method,pregnancy_status,expected_birth_date,observed_live_birth_count,stillbirth_count,birth_quantity_effect,birth_quantity_event_id,offspring_cohort_id,offspring_cohort_reference,offspring_birth_event_id,affects_authoritative_quantity,weaned_count,dam_identifier,sire_identifier,effective_at,performed_by_name,evidence_reference,notes,recorded_at',
  projectId, 'effective_at',
);
export const getHealthDueItems = (projectId: string) => many<HealthDueItemRead>(
  'livestock_health_due_items_read',
  'id,organization_id,project_id,cohort_id,cohort_reference,animal_id,animal_identifier,due_kind,due_on,medicine_product_id,product_reference,product_name,source_health_event_id,basis_reference,notes,closure_id,closure_kind,closed_on,closed_by_name,closure_health_event_id,closure_evidence_reference,closure_notes,due_status,days_until_due,recorded_at',
  projectId, 'due_on',
);
export const getFeedItems = (projectId: string) => many<FeedItemRead>(
  'livestock_feed_items_read',
  'id,organization_id,project_id,item_reference,name,feed_category,issue_unit,notes,created_at',
  projectId,
);
export const getFeedIssues = (projectId: string) => many<FeedIssueRead>(
  'livestock_feed_issues_read',
  'id,organization_id,project_id,cohort_id,cohort_reference,feed_item_id,item_reference,feed_item_name,feed_category,quantity,unit,effective_at,feeding_period_start,feeding_period_end,issued_by_name,evidence_reference,notes,recorded_at,unit_price_minor_units,issued_value_minor_units,currency,source_journal_line_id,cost_attribution_id,cost_attribution_active',
  projectId, 'effective_at',
);

export const getFeedIssuesForProjects = (organizationId: string, projectIds: readonly string[]) =>
  many<FeedIssueRead>(
    'livestock_feed_issues_read',
    'id,organization_id,project_id,cohort_id,cohort_reference,feed_item_id,item_reference,feed_item_name,feed_category,quantity,unit,effective_at,feeding_period_start,feeding_period_end,issued_by_name,evidence_reference,notes,recorded_at,unit_price_minor_units,issued_value_minor_units,currency,source_journal_line_id,cost_attribution_id,cost_attribution_active',
    { organizationId, projectIds },
    'effective_at',
  );

export type FeedCostMetricRead = {
  cohort_id: string; organization_id: string; project_id: string; cohort_reference: string;
  currency: string;
  previous_weight_at: string | null; latest_weight_at: string | null;
  feed_quantity_kg: string | null; weight_gain_kg: string | null;
  feed_cost_minor_units: string | null; cost_per_kg_gain_minor_units: string | null;
  unvalued_issue_count: number; mismatched_currency_count: number; reversed_cost_count: number;
  cost_status: string;
};

export const getFeedCostMetrics = (projectId: string) => many<FeedCostMetricRead>(
  'livestock_feed_cost_metrics',
  'cohort_id,organization_id,project_id,cohort_reference,currency,previous_weight_at,latest_weight_at,feed_quantity_kg,weight_gain_kg,feed_cost_minor_units,cost_per_kg_gain_minor_units,unvalued_issue_count,mismatched_currency_count,reversed_cost_count,cost_status',
  projectId, 'cohort_reference',
);
export const getFcrMetrics = (projectId: string) => many<FcrMetricRead>(
  'livestock_feed_conversion_metrics',
  'cohort_id,organization_id,project_id,cohort_reference,previous_weight_event_id,previous_weight_at,latest_weight_event_id,latest_weight_at,feed_quantity_kg,weight_gain_kg,fcr,metric_status',
  projectId, 'cohort_reference',
);

export const getFcrMetricsForProjects = (organizationId: string, projectIds: readonly string[]) =>
  many<FcrMetricRead>(
    'livestock_feed_conversion_metrics',
    'cohort_id,organization_id,project_id,cohort_reference,previous_weight_event_id,previous_weight_at,latest_weight_event_id,latest_weight_at,feed_quantity_kg,weight_gain_kg,fcr,metric_status',
    { organizationId, projectIds },
    'cohort_reference',
  );
