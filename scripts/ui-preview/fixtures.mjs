/**
 * Synthetic, clearly-labelled fixture rows for the offline UI preview mock.
 * Every reference starts with DEMO-UI so the in-app DemoBanner renders and
 * nothing here can be mistaken for customer evidence.
 *
 * Only the read models the pages actually query are populated; any view not
 * listed resolves to an empty array, which exercises the empty states.
 */
const ORG = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const RE = '33333333-3333-4333-8333-333333333331';
const AG = '33333333-3333-4333-8333-333333333332';
const LS = '33333333-3333-4333-8333-333333333333';
const LS2 = '33333333-3333-4333-8333-333333333334';
const PF = '44444444-4444-4444-8444-444444444441';
const COH1 = '55555555-5555-4555-8555-555555555551';
const COH2 = '55555555-5555-4555-8555-555555555552';
const NOW = '2026-09-01T09:00:00.000Z';

export const DEMO_USER = {
  id: USER,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'preview@terranex.local',
  email_confirmed_at: NOW,
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {},
  created_at: NOW,
  updated_at: NOW,
};

const projects = [
  { id: RE, organization_id: ORG, name: 'مشروع النخيل السكني', internal_reference: 'DEMO-UI-RE-001', description: 'تطوير وبيع وحدات سكنية في القاهرة الجديدة.', lifecycle_state: 'FUNDING', reporting_currency: 'EGP', sector: 'REAL_ESTATE', created_at: '2026-03-01T09:00:00.000Z' },
  { id: AG, organization_id: ORG, name: 'مزرعة الوادي — قمح وذرة', internal_reference: 'DEMO-UI-AG-001', description: null, lifecycle_state: 'DRAFT', reporting_currency: 'EGP', sector: 'AGRICULTURE', created_at: '2026-04-01T09:00:00.000Z' },
  { id: LS, organization_id: ORG, name: 'مشروع تسمين الخراف', internal_reference: 'DEMO-UI-LS-001', description: 'دورة تسمين موسمية.', lifecycle_state: 'ACTIVE', reporting_currency: 'EGP', sector: 'LIVESTOCK', created_at: '2026-05-01T09:00:00.000Z' },
  // A second livestock project in a different reporting currency. The farm
  // dashboard must show EGP and OMR side by side and never add them.
  { id: LS2, organization_id: ORG, name: 'فرع الخليج — تسمين أغنام', internal_reference: 'DEMO-UI-LS-002', description: 'دفعة أغنام بعملة تقرير مختلفة.', lifecycle_state: 'ACTIVE', reporting_currency: 'OMR', sector: 'LIVESTOCK', created_at: '2026-04-01T09:00:00.000Z' },
];

const populated = {
  organizations: [{ id: ORG, name: 'شركة تيرانكس للاستثمار (معاينة)', reporting_currency: 'EGP', created_at: NOW }],
  memberships: [
    { id: 'm1', organization_id: ORG, user_id: USER, role: process.env.MOCK_MEMBERSHIP_ROLE ?? 'OWNER', status: 'ACTIVE', created_at: NOW },
    // A farm worker and a vet already on the team, so the owner's people screen
    // shows every role it can hand out.
    { id: 'm2', organization_id: ORG, user_id: '22222222-2222-4222-8222-222222222223', role: 'FARM_WORKER', status: 'ACTIVE', created_at: '2026-07-01T09:00:00.000Z' },
    { id: 'm3', organization_id: ORG, user_id: '22222222-2222-4222-8222-222222222224', role: 'VET', status: 'ACTIVE', created_at: '2026-07-02T09:00:00.000Z' },
  ],
  organization_invites_read: [
    { id: 'inv1', organization_id: ORG, role: 'FARM_WORKER', note: 'عامل الحظيرة الشمالية', created_by: USER, created_at: NOW, expires_at: '2026-12-12T09:00:00.000Z', accepted_by: null, accepted_at: null, revoked_at: null, status: 'PENDING' },
  ],
  investment_projects: projects,
  investment_portfolios_read: [
    { id: PF, organization_id: ORG, name: 'محفظة الدلتا', description: 'مشاريع الوجه البحري تحت إدارة واحدة', status: 'ACTIVE', responsible_manager_id: USER, created_by: USER, created_at: NOW, updated_at: NOW },
  ],
  investment_portfolio_state_history_read: [
    { id: 'h1', organization_id: ORG, portfolio_id: PF, previous_status: null, new_status: 'DRAFT', reason: null, changed_by: USER, changed_at: '2026-06-01T09:00:00.000Z' },
    { id: 'h2', organization_id: ORG, portfolio_id: PF, previous_status: 'DRAFT', new_status: 'ACTIVE', reason: 'اعتماد الإدارة', changed_by: USER, changed_at: '2026-06-05T09:00:00.000Z' },
  ],
  portfolio_project_assignments_read: [
    { id: 'a1', organization_id: ORG, portfolio_id: PF, investment_project_id: RE, project_name: projects[0].name, project_sector: 'REAL_ESTATE', project_internal_reference: 'DEMO-UI-RE-001', project_lifecycle_state: 'FUNDING', assigned_by: USER, assigned_at: '2026-06-06T09:00:00.000Z', removed_by: null, removed_at: null, removal_reason: null },
    { id: 'a2', organization_id: ORG, portfolio_id: PF, investment_project_id: AG, project_name: projects[1].name, project_sector: 'AGRICULTURE', project_internal_reference: 'DEMO-UI-AG-001', project_lifecycle_state: 'DRAFT', assigned_by: USER, assigned_at: '2026-06-07T09:00:00.000Z', removed_by: null, removed_at: null, removal_reason: null },
  ],
  owner_weekly_cash_read: [
    { organization_id: ORG, week_start: '2026-11-23', currency: 'EGP', in_minor_units: '240000000', out_minor_units: '90000000' },
    { organization_id: ORG, week_start: '2026-11-16', currency: 'EGP', in_minor_units: '180000000', out_minor_units: '120000000' },
    { organization_id: ORG, week_start: '2026-11-09', currency: 'EGP', in_minor_units: '60000000', out_minor_units: '80000000' },
  ],
  owner_overdue_obligations_read: [
    { organization_id: ORG, project_id: RE, obligation_id: 'o1', description: 'مقاول الهيكل الخرساني — الدفعة الثانية', currency: 'EGP', outstanding_minor_units: '550000000', due_date: '2026-11-10', days_overdue: 17 },
  ],
  owner_bank_line_suggestions_read: [
    { line_id: 'sl1', organization_id: ORG, project_id: RE, cash_account_id: 'c1', transaction_date: '2026-11-25', amount_minor_units: '-550000000', currency: 'EGP', description: 'تحويل صادر — شركة البناء الحديث', suggestion_kind: 'PAY_OBLIGATION', suggested_obligation_id: 'o1', suggested_obligation_description: 'مقاول الهيكل الخرساني — الدفعة الثانية' },
    { line_id: 'sl2', organization_id: ORG, project_id: RE, cash_account_id: 'c1', transaction_date: '2026-11-26', amount_minor_units: '240000000', currency: 'EGP', description: 'إيداع وارد — تحصيل قسط', suggestion_kind: 'RECORD_INFLOW', suggested_obligation_id: null, suggested_obligation_description: null },
  ],
  project_cash_position_read: [
    { cash_account_id: 'c-ls', organization_id: ORG, project_id: LS, name: 'خزينة المزرعة', currency: 'EGP', balance_minor_units: '250000000', last_posting_date: '2026-08-30' },
    { cash_account_id: 'c1', organization_id: ORG, project_id: RE, name: 'البنك الأهلي — حساب المشروع', currency: 'EGP', balance_minor_units: '1250000000', last_posting_date: '2026-08-28' },
    { cash_account_id: 'c2', organization_id: ORG, project_id: RE, name: 'صندوق الموقع', currency: 'EGP', balance_minor_units: '4500000', last_posting_date: '2026-08-30' },
  ],
  cost_obligation_position_read: [
    { obligation_id: 'o1', organization_id: ORG, project_id: RE, party_id: 'p1', description: 'مقاول الهيكل الخرساني — الدفعة الثانية', amount_minor_units: '850000000', currency: 'EGP', transaction_date: '2026-08-10', cost_treatment: 'CAPITALIZABLE_WIP', status: 'AUTHORIZED', prepared_by: USER, authorized_by: USER, authorized_at: '2026-08-11T09:00:00.000Z', created_at: '2026-08-10T09:00:00.000Z', paid_minor_units: '300000000', outstanding_minor_units: '550000000', is_posted: true, is_reversed: false, authorization_batch_id: 'b1', reversal_batch_id: null },
    { obligation_id: 'o2', organization_id: ORG, project_id: RE, party_id: 'p2', description: 'استشاري التصميم — أتعاب', amount_minor_units: '12000000', currency: 'EGP', transaction_date: '2026-08-20', cost_treatment: 'EXPENSE', status: 'DRAFT', prepared_by: USER, authorized_by: null, authorized_at: null, created_at: '2026-08-20T09:00:00.000Z', paid_minor_units: '0', outstanding_minor_units: '12000000', is_posted: false, is_reversed: false, authorization_batch_id: null, reversal_batch_id: null },
  ],
  parties: [
    { id: 'p1', organization_id: ORG, legal_name: 'شركة البناء الحديث', party_type: 'ORGANIZATION' },
    { id: 'p2', organization_id: ORG, legal_name: 'م. أحمد عبد الرحمن', party_type: 'PERSON' },
    { id: 'p3', organization_id: ORG, legal_name: 'مستثمر خاص — محمد علي', party_type: 'PERSON' },
  ],
  party_roles: [
    { id: 'prol1', organization_id: ORG, party_id: 'p1', role: 'SUPPLIER', created_at: NOW },
    { id: 'prol2', organization_id: ORG, party_id: 'p1', role: 'TRANSPORTER', created_at: NOW },
    { id: 'prol3', organization_id: ORG, party_id: 'p2', role: 'VET', created_at: NOW },
    { id: 'prol4', organization_id: ORG, party_id: 'p3', role: 'CUSTOMER', created_at: NOW },
  ],
  // GF-031 feed and medicine stock. Three items: healthy cover, low cover and
  // one already out, so the balance, the days-of-cover alert and the movement
  // log all have something to show. Synthetic, DEMO-UI only.
  livestock_inventory_balance_read: [
    { project_id: LS, item_id: '66666666-6666-4666-8666-666666666661', name: 'علف مركز تسمين 14%', kind: 'CONCENTRATE', unit: 'BAG', unit_price_minor_units: 42000, currency: 'EGP', supplier_name: 'شركة أعلاف الدلتا', reorder_level: '20', received_quantity: '120', issued_quantity: '78', balance: '42', average_cost_minor_units: 42000, stock_value_minor_units: 1764000, stock_status: 'OK' },
    { project_id: LS, item_id: '66666666-6666-4666-8666-666666666662', name: 'تبن برسيم', kind: 'ROUGHAGE', unit: 'KG', unit_price_minor_units: 9500, currency: 'EGP', supplier_name: 'مزارع الوادي', reorder_level: '15', received_quantity: '60', issued_quantity: '49', balance: '11', average_cost_minor_units: 9500, stock_value_minor_units: 104500, stock_status: 'LOW' },
    { project_id: LS, item_id: '66666666-6666-4666-8666-666666666663', name: 'مضاد حيوي واسع المدى', kind: 'MEDICINE', unit: 'BOTTLE', unit_price_minor_units: 18000, currency: 'EGP', supplier_name: 'صيدلية بيطرية', reorder_level: '10', received_quantity: '30', issued_quantity: '30', balance: '0', average_cost_minor_units: 18000, stock_value_minor_units: 0, stock_status: 'OUT' },
  ],
  livestock_inventory_coverage_read: [
    { project_id: LS, item_id: '66666666-6666-4666-8666-666666666661', name: 'علف مركز تسمين 14%', kind: 'CONCENTRATE', unit: 'BAG', balance: '42', reorder_level: '20', stock_status: 'OK', daily_use: '2.4', days_left: 17 },
    { project_id: LS, item_id: '66666666-6666-4666-8666-666666666662', name: 'تبن برسيم', kind: 'ROUGHAGE', unit: 'KG', balance: '11', reorder_level: '15', stock_status: 'LOW', daily_use: '0.9', days_left: 12 },
    { project_id: LS, item_id: '66666666-6666-4666-8666-666666666663', name: 'مضاد حيوي واسع المدى', kind: 'MEDICINE', unit: 'BOTTLE', balance: '0', reorder_level: '10', stock_status: 'OUT', daily_use: '0.2', days_left: 0 },
  ],
  livestock_inventory_movements_read: [
    { project_id: LS, id: '67777777-7777-4777-8777-777777777771', item_name: 'علف مركز تسمين 14%', kind: 'CONCENTRATE', unit: 'BAG', movement_kind: 'PURCHASE', quantity: '120', unit_price_minor_units: 42000, value_minor_units: 5040000, currency: 'EGP', cohort_reference: null, animal_number: null, supplier_name: 'شركة أعلاف الدلتا', effective_at: '2026-11-20T08:00:00.000Z', note: 'دفعة أعلاف أول الشهر' },
    { project_id: LS, id: '67777777-7777-4777-8777-777777777772', item_name: 'علف مركز تسمين 14%', kind: 'CONCENTRATE', unit: 'BAG', movement_kind: 'CONSUMPTION', quantity: '42', unit_price_minor_units: 42000, value_minor_units: 1764000, currency: 'EGP', cohort_reference: 'LS-COH-01', animal_number: null, supplier_name: null, effective_at: '2026-11-28T06:30:00.000Z', note: 'صرف أسبوعي للدفعة' },
    { project_id: LS, id: '67777777-7777-4777-8777-777777777773', item_name: 'تبن برسيم', kind: 'ROUGHAGE', unit: 'KG', movement_kind: 'CONSUMPTION', quantity: '36', unit_price_minor_units: 9500, value_minor_units: 342000, currency: 'EGP', cohort_reference: 'LS-COH-01', animal_number: null, supplier_name: null, effective_at: '2026-12-01T06:30:00.000Z', note: null },
    { project_id: LS, id: '67777777-7777-4777-8777-777777777774', item_name: 'مضاد حيوي واسع المدى', kind: 'MEDICINE', unit: 'BOTTLE', movement_kind: 'CONSUMPTION', quantity: '30', unit_price_minor_units: 18000, value_minor_units: 540000, currency: 'EGP', cohort_reference: 'LS-COH-01', animal_number: '103', supplier_name: null, effective_at: '2026-12-02T09:15:00.000Z', note: 'علاج حالة تنفسية' },
  ],
  livestock_head_inventory_cost_read: [
    { project_id: LS, animal_id: '68888888-8888-4888-8888-888888888881', owner_number: 'EG-0007', cohort_id: COH1, feed_direct_minor_units: 0, feed_batch_share_minor_units: 126000, medicine_direct_minor_units: 540000, medicine_batch_share_minor_units: 0, total_inventory_cost_minor_units: 666000, currency: 'EGP' },
  ],
  livestock_purchases_read: [
    { purchase_id: 'lp1', organization_id: ORG, project_id: LS, supplier_party_id: 'p1', supplier_name: 'شركة البناء الحديث', purchase_reference: 'DEMO-UI-PUR-014', agreement_reference: 'اتفاق توريد', effective_at: '2026-09-12', evidence_reference: null, notes: null, prepared_by: USER, prepared_at: NOW, line_count: 2, total_quantity: 40, agreed_total_minor_units: '27200000' },
  ],
  livestock_sales_read: [
    { sale_id: 'ls1', organization_id: ORG, project_id: LS, buyer_party_id: 'p3', buyer_name: 'مستثمر خاص — محمد علي', sale_reference: 'DEMO-UI-SAL-003', agreement_reference: null, sale_date: '2026-10-02', currency: 'EGP', terms: null, evidence_reference: null, state: 'APPROVED', control_state: 'APPROVED', prepared_by: USER, prepared_at: NOW, approved_by: USER, approved_at: NOW, control_transfer_date: null, control_transfer_evidence_reference: null, control_transferred_by: null, control_transferred_at: null, line_count: 1, total_quantity: 5, agreed_total_minor_units: '9000000', recognition_id: null, recognition_date: null, revenue_journal_batch_id: null, recognized_revenue_minor_units: null, collected_minor_units: null, outstanding_receivable_minor_units: null },
  ],
  project_participants: [
    { id: 'pp1', organization_id: ORG, project_id: RE, party_id: 'p3', role: 'INVESTOR', created_at: NOW, parties: { legal_name: 'مستثمر خاص — محمد علي' } },
  ],
  agreement_versions: [
    { id: 'av1', project_id: RE, version_no: 1, status: 'ACTIVE', effective_date: '2026-03-15', activated_at: '2026-03-15T09:00:00.000Z', terms_hash: 'demo' },
  ],
  project_capital_position_read: [
    { project_id: RE, currency: 'EGP', committed_minor_units: '5000000000', called_minor_units: '2000000000', contributed_minor_units: '1500000000', receivable_minor_units: '500000000' },
  ],
  partner_capital_position_read: [
    { participant_id: 'pp1', agreement_version_id: 'av1', commitment_minor_units: '5000000000', called_minor_units: '2000000000', contributed_minor_units: '1500000000', receivable_minor_units: '500000000', currency: 'EGP' },
  ],
  commitment_terms_read: [
    { id: 'ct1', participant_id: 'pp1', agreement_version_id: 'av1', commitment_minor_units: '5000000000', currency: 'EGP' },
  ],
  capital_calls: [
    { id: 'cc1', project_id: RE, status: 'ISSUED', reference: 'CALL-1', due_date: '2026-07-01', issued_at: '2026-06-01T09:00:00.000Z', agreement_version_id: 'av1' },
  ],
  capital_call_lines_read: [
    { id: 'cl1', capital_call_id: 'cc1', participant_id: 'pp1', amount_minor_units: '2000000000', currency: 'EGP' },
  ],
  contributions_read: [
    { id: 'cn1', project_id: RE, capital_call_id: 'cc1', participant_id: 'pp1', agreement_version_id: 'av1', contribution_minor_units: '1500000000', currency: 'EGP', occurred_on: '2026-06-20', created_at: '2026-06-20T09:00:00.000Z' },
  ],
  accounting_periods_read: [
    { period_id: 'pd1', organization_id: ORG, project_id: RE, reporting_currency: 'EGP', start_date: '2026-07-01', end_date: '2026-09-30', status: 'OPEN', version: 1, supersedes_period_id: null, opened_at: '2026-07-01T09:00:00.000Z', opened_by: USER, closed_at: null, closed_by: null, source_close_run_id: null, source_close_version: null, source_close_snapshot_id: null },
    { period_id: 'pd0', organization_id: ORG, project_id: RE, reporting_currency: 'EGP', start_date: '2026-04-01', end_date: '2026-06-30', status: 'CLOSED', version: 1, supersedes_period_id: null, opened_at: '2026-04-01T09:00:00.000Z', opened_by: USER, closed_at: '2026-07-05T09:00:00.000Z', closed_by: USER, source_close_run_id: 'cr0', source_close_version: 1, source_close_snapshot_id: 'sn0' },
  ],
  real_estate_project_profiles: [
    { id: 'rp1', organization_id: ORG, project_id: RE, strategy: 'DEVELOP_SELL', jurisdiction: 'EG' },
  ],
  property_asset_workspace_read: [
    { property_asset_id: 'pa1', organization_id: ORG, project_id: RE, name: 'قطعة 12 — النخيل', asset_reference: 'DEMO-UI-PA-12', strategy: 'DEVELOP_SELL', jurisdiction: 'EG', operational_state: 'DEVELOPING', state_changed_at: '2026-05-01T09:00:00.000Z', title_status: 'REGISTERED', title_effective_date: '2026-04-10', title_evidence_reference: 'DEED-DEMO', possession_status: 'IN_POSSESSION', possession_effective_date: '2026-04-15', possession_evidence_reference: null, acquisition_id: 'acq1', acquisition_state: 'COMPLETED', contract_reference: 'CT-DEMO-1', contract_date: '2026-04-01', consideration_minor_units: '3000000000', closing_costs_minor_units: '50000000', acquisition_currency: 'EGP', consideration_obligation_id: null, acquisition_payment_status: 'PAID' },
    { property_asset_id: 'pa2', organization_id: ORG, project_id: RE, name: 'قطعة 13 — النخيل', asset_reference: 'DEMO-UI-PA-13', strategy: 'DEVELOP_SELL', jurisdiction: 'EG', operational_state: 'CANDIDATE', state_changed_at: '2026-08-01T09:00:00.000Z', title_status: null, title_effective_date: null, title_evidence_reference: null, possession_status: null, possession_effective_date: null, possession_evidence_reference: null, acquisition_id: null, acquisition_state: 'NOT_STARTED', contract_reference: null, contract_date: null, consideration_minor_units: null, closing_costs_minor_units: null, acquisition_currency: null, consideration_obligation_id: null, acquisition_payment_status: 'NONE' },
  ],
  cross_sector_asset_register_read: [
    { organization_id: ORG, project_id: RE, project_name: projects[0].name, project_sector: 'REAL_ESTATE', project_currency: 'EGP', portfolio_id: PF, portfolio_name: 'محفظة الدلتا', asset_kind: 'PROPERTY_ASSET', asset_id: 'pa1', asset_name: 'قطعة 12 — النخيل', asset_reference: 'DEMO-UI-PA-12', asset_classification: 'DEVELOPMENT', operational_state: 'DEVELOPING', operational_state_basis: 'LIFECYCLE', acquisition_cost_minor_units: '3050000000', acquisition_cost_currency: 'EGP', acquisition_cost_status: 'RECORDED', latest_approved_valuation_minor_units: null, latest_approved_valuation_currency: null, latest_approved_valuation_date: null, latest_approved_valuation_status: 'NOT_RECORDED', realized_result_minor_units: null, realized_result_currency: null, realized_result_status: 'NOT_DISPOSED', registered_by: USER, registered_at: '2026-04-01T09:00:00.000Z' },
    { organization_id: ORG, project_id: AG, project_name: projects[1].name, project_sector: 'AGRICULTURE', project_currency: 'EGP', portfolio_id: PF, portfolio_name: 'محفظة الدلتا', asset_kind: 'FARM', asset_id: 'f1', asset_name: 'مزرعة الوادي الشرقية', asset_reference: null, asset_classification: null, operational_state: 'ACTIVE', operational_state_basis: 'FARM_STATUS', acquisition_cost_minor_units: null, acquisition_cost_currency: null, acquisition_cost_status: 'NOT_APPLICABLE', latest_approved_valuation_minor_units: null, latest_approved_valuation_currency: null, latest_approved_valuation_date: null, latest_approved_valuation_status: 'NOT_APPLICABLE', realized_result_minor_units: null, realized_result_currency: null, realized_result_status: 'NOT_APPLICABLE', registered_by: USER, registered_at: '2026-04-20T09:00:00.000Z' },
  ],
  sector_performance_read: [
    { organization_id: ORG, sector: 'REAL_ESTATE', currency: 'EGP', org_reporting_currency: 'EGP', project_count: 1, asset_count: 2, fx_status: 'SAME_CURRENCY', fx_rate_snapshot_id: null, fx_rate_date: null, cash_balance_minor_units: '1254500000', revenue_recognized_minor_units: '0', cost_of_sale_minor_units: '0', expense_posted_minor_units: '0', wip_posted_minor_units: '850000000', contributions_received_minor_units: '1500000000', receivable_open_minor_units: '0', payable_open_minor_units: '550000000', realized_result_minor_units: '0', converted_cash_balance_minor_units: '1254500000', converted_revenue_recognized_minor_units: '0', converted_contributions_received_minor_units: '1500000000', converted_realized_result_minor_units: '0' },
  ],
  // -------------------------------------------------------------------------
  // H1 qualified-result and by-currency read models (ADR 0034).
  //
  // These were absent from this harness after the H1 tranche landed, so every
  // H1 consumer — the project brief's Capital and Result panels, the project
  // position summary, and the Home sector table — silently rendered its empty
  // state here. The interface looked finished while the domain contract was
  // never exercised in a browser.
  //
  // The real-estate project deliberately holds TWO currencies, and they differ
  // in minor-unit scale (EGP has 2 decimals, OMR has 3). That is the exact
  // shape of the defect the per-currency contracts exist to prevent:
  // 12,545,000.00 EGP and 5,000,000.000 OMR must never surface as one figure.
  // `unclassified_eligible_minor_units` is non-zero so the "not yet classified"
  // disclosure is visible too, not just present in CSS.
  // -------------------------------------------------------------------------
  project_cash_by_currency_read: [
    { organization_id: ORG, project_id: RE, currency: 'EGP', account_count: 2, cash_balance_minor_units: '1254500000', posted_line_count: 34, currency_mismatch_line_count: 0, has_active_posted_movement: true },
    { organization_id: ORG, project_id: RE, currency: 'OMR', account_count: 1, cash_balance_minor_units: '5000000000', posted_line_count: 6, currency_mismatch_line_count: 1, has_active_posted_movement: true },
    { organization_id: ORG, project_id: AG, currency: 'EGP', account_count: 1, cash_balance_minor_units: '240000000', posted_line_count: 12, currency_mismatch_line_count: 0, has_active_posted_movement: true },
    { organization_id: ORG, project_id: LS, currency: 'EGP', account_count: 1, cash_balance_minor_units: '88000000', posted_line_count: 8, currency_mismatch_line_count: 0, has_active_posted_movement: false },
  ],
  project_capital_by_currency_read: [
    { organization_id: ORG, project_id: RE, currency: 'EGP', committed_minor_units: '150000000000', called_minor_units: '150000000000', contributed_minor_units: '150000000000', receivable_minor_units: '0', uncalled_minor_units: '0', call_line_count: 3 },
    { organization_id: ORG, project_id: RE, currency: 'USD', committed_minor_units: '20000000', called_minor_units: '10000000', contributed_minor_units: '10000000', receivable_minor_units: '10000000', uncalled_minor_units: '10000000', call_line_count: 2 },
    { organization_id: ORG, project_id: AG, currency: 'EGP', committed_minor_units: '40000000000', called_minor_units: '25000000000', contributed_minor_units: '25000000000', receivable_minor_units: '15000000000', uncalled_minor_units: '15000000000', call_line_count: 2 },
  ],
  project_result_by_currency_read: [
    {
      project_id: RE, organization_id: ORG, sector: 'REAL_ESTATE', currency: 'EGP',
      result_basis: 'REAL_ESTATE_DISPOSAL_AND_RENTAL',
      cost_classification_status: 'PARTIAL',
      evidence_status: 'COMPLETE',
      management_result: {
        amount_minor_units: '480000000', currency: 'EGP',
        basis: 'REAL_ESTATE_DISPOSAL_AND_RENTAL',
        cost_classification_status: 'PARTIAL', evidence_status: 'COMPLETE',
        policy_availability: ['BD-006', 'BD-008'], as_of: '2026-09-01',
      },
      sale_revenue_minor_units: '900000000', rental_revenue_minor_units: '150000000',
      cogs_derecognized_minor_units: '420000000', realized_disposal_minor_units: '500000000',
      selling_costs_minor_units: '20000000', attributed_operating_cost_minor_units: '520000000',
      selling_cost_attributed_minor_units: '20000000', project_overhead_minor_units: '120000000',
      excluded_from_result_minor_units: '20000000', unclassified_eligible_minor_units: '35000000',
      expense_outside_classification_scope_minor_units: '0',
      result_revenue_minor_units: '1050000000', result_deducted_cost_minor_units: '570000000',
      evidence_evidenced_count: 4, evidence_subject_count: 4, as_of: '2026-09-01',
    },
    {
      project_id: RE, organization_id: ORG, sector: 'REAL_ESTATE', currency: 'OMR',
      result_basis: 'REAL_ESTATE_DISPOSAL_AND_RENTAL',
      cost_classification_status: 'COMPLETE',
      evidence_status: 'COMPLETE',
      management_result: {
        amount_minor_units: '185000000', currency: 'OMR',
        basis: 'REAL_ESTATE_DISPOSAL_AND_RENTAL',
        cost_classification_status: 'COMPLETE', evidence_status: 'COMPLETE',
        policy_availability: ['BD-006', 'BD-008'], as_of: '2026-09-01',
      },
      sale_revenue_minor_units: '400000000', rental_revenue_minor_units: '0',
      cogs_derecognized_minor_units: '200000000', realized_disposal_minor_units: '200000000',
      selling_costs_minor_units: '15000000', attributed_operating_cost_minor_units: '215000000',
      selling_cost_attributed_minor_units: '15000000', project_overhead_minor_units: '0',
      excluded_from_result_minor_units: '0', unclassified_eligible_minor_units: '0',
      expense_outside_classification_scope_minor_units: '0',
      result_revenue_minor_units: '400000000', result_deducted_cost_minor_units: '215000000',
      evidence_evidenced_count: 2, evidence_subject_count: 2, as_of: '2026-09-01',
    },
    {
      project_id: AG, organization_id: ORG, sector: 'AGRICULTURE', currency: 'EGP',
      result_basis: 'AGRICULTURE_ENTERPRISE_OPERATING',
      cost_classification_status: 'PARTIAL',
      evidence_status: 'PARTIAL',
      management_result: {
        amount_minor_units: '62000000', currency: 'EGP',
        basis: 'AGRICULTURE_ENTERPRISE_OPERATING',
        cost_classification_status: 'PARTIAL', evidence_status: 'PARTIAL',
        policy_availability: ['BD-006', 'BD-008'], as_of: '2026-09-01',
      },
      sale_revenue_minor_units: '210000000', rental_revenue_minor_units: '0',
      cogs_derecognized_minor_units: '0', realized_disposal_minor_units: '0',
      selling_costs_minor_units: '0', attributed_operating_cost_minor_units: '148000000',
      selling_cost_attributed_minor_units: '0', project_overhead_minor_units: '0',
      excluded_from_result_minor_units: '0', unclassified_eligible_minor_units: '9000000',
      expense_outside_classification_scope_minor_units: '0',
      result_revenue_minor_units: '210000000', result_deducted_cost_minor_units: '148000000',
      evidence_evidenced_count: 3, evidence_subject_count: 5, as_of: '2026-09-01',
    },
  ],
  sector_management_result_read: [
    {
      organization_id: ORG, sector: 'REAL_ESTATE', currency: 'EGP', project_count: 1,
      result_basis: 'REAL_ESTATE_DISPOSAL_AND_RENTAL',
      cost_classification_status: 'PARTIAL', evidence_status: 'COMPLETE',
      management_result: {
        amount_minor_units: '480000000', currency: 'EGP',
        basis: 'REAL_ESTATE_DISPOSAL_AND_RENTAL',
        cost_classification_status: 'PARTIAL', evidence_status: 'COMPLETE',
        policy_availability: ['BD-006', 'BD-008'], as_of: '2026-09-01',
      },
      sale_revenue_minor_units: '900000000', rental_revenue_minor_units: '150000000',
      realized_disposal_minor_units: '500000000', selling_costs_minor_units: '20000000',
      attributed_operating_cost_minor_units: '520000000',
      selling_cost_attributed_minor_units: '20000000', project_overhead_minor_units: '120000000',
      excluded_from_result_minor_units: '20000000', unclassified_eligible_minor_units: '35000000',
      expense_outside_classification_scope_minor_units: '0',
      result_deducted_cost_minor_units: '570000000',
      evidence_evidenced_count: 4, evidence_subject_count: 4, as_of: '2026-09-01',
    },
    {
      organization_id: ORG, sector: 'AGRICULTURE', currency: 'EGP', project_count: 1,
      result_basis: 'AGRICULTURE_ENTERPRISE_OPERATING',
      cost_classification_status: 'PARTIAL', evidence_status: 'PARTIAL',
      management_result: {
        amount_minor_units: '62000000', currency: 'EGP',
        basis: 'AGRICULTURE_ENTERPRISE_OPERATING',
        cost_classification_status: 'PARTIAL', evidence_status: 'PARTIAL',
        policy_availability: ['BD-006', 'BD-008'], as_of: '2026-09-01',
      },
      sale_revenue_minor_units: '210000000', rental_revenue_minor_units: '0',
      realized_disposal_minor_units: '0', selling_costs_minor_units: '0',
      attributed_operating_cost_minor_units: '148000000',
      selling_cost_attributed_minor_units: '0', project_overhead_minor_units: '0',
      excluded_from_result_minor_units: '0', unclassified_eligible_minor_units: '9000000',
      expense_outside_classification_scope_minor_units: '0',
      result_deducted_cost_minor_units: '148000000',
      evidence_evidenced_count: 3, evidence_subject_count: 5, as_of: '2026-09-01',
    },
  ],
  organization_financial_consolidation_read: [
    { organization_id: ORG, level: 'CONSOLIDATED', currency: null, org_reporting_currency: 'EGP', project_count: 3, cash_balance_minor_units: '1254500000', receivable_open_minor_units: '0', revenue_recognized_minor_units: '0', cost_of_sale_minor_units: '0', expense_posted_minor_units: '0', wip_posted_minor_units: '850000000', contributions_received_minor_units: '1500000000', payable_open_minor_units: '550000000', paid_minor_units: '300000000', retention_held_minor_units: '0', disputed_obligations: 0, overdue_obligations: 1, fx_status: 'CONSOLIDATED_AT_RATE', converted_cash_balance_minor_units: '1254500000', converted_payable_open_minor_units: '550000000', converted_paid_minor_units: '300000000' },
  ],
  financial_integrity_signals_read: [
    { organization_id: ORG, project_id: RE, signal_code: 'OBLIGATION_OVERDUE', signal_label_ar: 'التزامات متأخرة السداد', severity: 'WARNING', subject_count: 1, amount_minor_units: '550000000', currency: 'EGP' },
    { organization_id: ORG, project_id: RE, signal_code: 'BANK_LINES_UNRECONCILED', signal_label_ar: 'سطور بنكية غير مطابقة', severity: 'CRITICAL', subject_count: 3, amount_minor_units: null, currency: 'EGP' },
  ],
  bank_statement_line_status_read: [
    { line_id: 'bl1', organization_id: ORG, project_id: RE, cash_account_id: 'c1', transaction_date: '2026-08-29', amount_minor_units: '150000000', currency: 'EGP', description: 'تحويل وارد — دفعة من مشترٍ', provider_reference: 'DEMO-UI-BANK-001', is_reconciled: false },
    { line_id: 'bl2', organization_id: ORG, project_id: RE, cash_account_id: 'c1', transaction_date: '2026-08-31', amount_minor_units: '25000000', currency: 'EGP', description: 'إيداع نقدي فرع التجمع', provider_reference: 'DEMO-UI-BANK-002', is_reconciled: false },
  ],
  // --- Cost control, per currency -----------------------------------------
  // `property_cost_control_read` unions budget lines and cost items into `keys`
  // keyed by (organization, project, asset, parcel, phase, category, currency),
  // so a category that has both an EGP obligation and an OMR obligation is TWO
  // rows. That is the shape that makes the `/operations` summary unsafe if it
  // reduces the rows into one scalar, so the fixture must contain it.
  property_cost_control_read: [
    { organization_id: ORG, project_id: RE, property_asset_id: 'pa1', parcel_id: null, phase_id: null, cost_category: 'CONSTRUCTION', currency: 'EGP', budget_minor_units: '900000000', committed_minor_units: '600000000', actual_minor_units: '350000000', variance_minor_units: '550000000' },
    { organization_id: ORG, project_id: RE, property_asset_id: 'pa1', parcel_id: null, phase_id: null, cost_category: 'CONSTRUCTION', currency: 'OMR', budget_minor_units: '12000000', committed_minor_units: '8000000', actual_minor_units: '4000000', variance_minor_units: '8000000' },
    { organization_id: ORG, project_id: RE, property_asset_id: 'pa1', parcel_id: null, phase_id: null, cost_category: 'DESIGN', currency: 'EGP', budget_minor_units: '40000000', committed_minor_units: '40000000', actual_minor_units: '40000000', variance_minor_units: '0' },
  ],
  property_cost_drilldown_read: [
    { property_cost_item_id: 'pci1', organization_id: ORG, project_id: RE, property_asset_id: 'pa1', parcel_id: null, phase_id: null, cost_category: 'CONSTRUCTION', policy_reference: 'POL-CONST-01', obligation_id: 'ob1', description: 'أعمال خرسانة — المقاول الرئيسي', cost_treatment: 'CAPITALIZABLE_WIP', obligation_status: 'AUTHORIZED', obligation_minor_units: '600000000', currency: 'EGP', committed_minor_units: '600000000', actual_minor_units: '350000000', originating_batch_id: 'jb1', is_reversed: false, authorized_at: '2026-05-10T09:00:00.000Z', classified_at: '2026-05-12T09:00:00.000Z' },
    { property_cost_item_id: 'pci2', organization_id: ORG, project_id: RE, property_asset_id: 'pa1', parcel_id: null, phase_id: null, cost_category: 'CONSTRUCTION', policy_reference: 'POL-CONST-01', obligation_id: 'ob2', description: 'توريد حديد — أمر شراء خارجي', cost_treatment: 'CAPITALIZABLE_WIP', obligation_status: 'AUTHORIZED', obligation_minor_units: '8000000', currency: 'OMR', committed_minor_units: '8000000', actual_minor_units: '4000000', originating_batch_id: 'jb2', is_reversed: false, authorized_at: '2026-06-02T09:00:00.000Z', classified_at: '2026-06-03T09:00:00.000Z' },
  ],
  // --- Official project position ------------------------------------------
  // One row per project: the view is driven by `investment_projects` and joins
  // each CTE on `currency = reporting_currency`, so the row is the reporting
  // currency's slice. A second currency here would contradict the contract.
  project_financial_position_read: [
    { project_id: RE, organization_id: ORG, project_name: 'مشروع النخيل السكني', sector: 'REAL_ESTATE', currency: 'EGP', cash_balance_minor_units: '1254500000', receivable_open_minor_units: '0', revenue_recognized_minor_units: '0', cost_of_sale_minor_units: '0', expense_posted_minor_units: '0', wip_posted_minor_units: '850000000', contributions_received_minor_units: '1500000000', payable_open_minor_units: '550000000', paid_minor_units: '300000000', retention_held_minor_units: '0', retention_declared_minor_units: '0', disputed_obligations: 0, overdue_obligations: 1, overdue_outstanding_minor_units: '550000000', budget_expense_minor_units: '0', budget_wip_minor_units: '900000000', committed_expense_minor_units: '0', committed_wip_minor_units: '600000000', available_expense_minor_units: '0', available_wip_minor_units: '300000000' },
  ],
  // --- Approval exception registry ----------------------------------------
  approval_exception_registry_read: [
    { exception_id: 'ex1', organization_id: ORG, project_id: RE, domain: 'PROCUREMENT_TOLERANCE', subject_type: 'supplier_invoice', subject_id: 'inv1', exception_kind: 'PRICE_TOLERANCE_EXCEEDED', amount_minor_units: '1250000', currency: 'EGP', status: 'OPEN', opened_by: USER, opened_at: '2026-08-20T09:00:00.000Z', decided_by: null, decided_at: null, reason: 'تجاوز سعر الفاتورة حد التسامح المعتمد.', severity: 'MEDIUM', owner_id: USER, due_date: '2026-09-20', replaces_exception_id: null },
  ],

  // ---- Livestock (health / reproduction cycle preview) -------------------
  livestock_sites_read: [
    { id: 'ls-site-1', organization_id: ORG, project_id: LS, name: 'عنبر التسمين ١', internal_reference: 'DEMO-UI-SITE-1', site_type: 'BARN', location_description: null, notes: null, created_by: USER, created_at: NOW },
  ],
  livestock_herds_read: [
    { id: 'ls-herd-1', organization_id: ORG, project_id: LS, name: 'قطيع التسمين', internal_reference: 'DEMO-UI-HERD-1', species: 'SHEEP', purpose: 'MEAT', breed_descriptor: 'بلدي', created_by: USER, created_at: NOW },
    { id: 'ls-herd-2', organization_id: ORG, project_id: LS, name: 'قطيع الإكاثر', internal_reference: 'DEMO-UI-HERD-2', species: 'SHEEP', purpose: 'BREEDING', breed_descriptor: 'فريزيان', created_by: USER, created_at: NOW },
  ],
  livestock_cohorts_read: [
    { id: 'ls-cohort-1', organization_id: ORG, project_id: LS, herd_id: 'ls-herd-1', herd_name: 'قطيع التسمين', herd_reference: 'DEMO-UI-HERD-1', species: 'SHEEP', purpose: 'MEAT', initial_site_id: 'ls-site-1', initial_site_name: 'عنبر التسمين ١', cohort_reference: 'DEMO-UI-LS-B1', origin_type: 'PURCHASED', origin_date: '2026-07-01', opening_headcount: 20, sex_composition: 'MIXED', breed_descriptor: null, opening_weight_value: null, opening_weight_unit: null, opening_weight_basis: null, origin_evidence_reference: null, notes: null, created_by: USER, created_at: NOW, lifecycle_state: 'ACTIVE', operational_inception_at: '2026-07-01T09:00:00.000Z', is_operational_as_of_now: true },
    { id: 'ls-cohort-2', organization_id: ORG, project_id: LS, herd_id: 'ls-herd-2', herd_name: 'قطيع الإكاثر', herd_reference: 'DEMO-UI-HERD-2', species: 'SHEEP', purpose: 'BREEDING', initial_site_id: 'ls-site-1', initial_site_name: 'عنبر التسمين ١', cohort_reference: 'مواليد DEMO-UI-002', origin_type: 'BORN', origin_date: '2026-08-20', opening_headcount: 0, sex_composition: null, breed_descriptor: null, opening_weight_value: null, opening_weight_unit: null, opening_weight_basis: null, origin_evidence_reference: null, notes: null, created_by: USER, created_at: NOW, lifecycle_state: 'ACTIVE', operational_inception_at: '2026-08-20T09:00:00.000Z', is_operational_as_of_now: true },
    { id: 'ls-cohort-3', organization_id: ORG, project_id: LS, herd_id: 'ls-herd-1', herd_name: 'قطيع التسمين', herd_reference: 'DEMO-UI-HERD-1', species: 'SHEEP', purpose: 'MEAT', initial_site_id: 'ls-site-1', initial_site_name: 'عنبر التسمين ١', cohort_reference: 'DEMO-UI-C-003', origin_type: 'PURCHASED', origin_date: '2026-08-01', opening_headcount: 0, sex_composition: 'MIXED', breed_descriptor: null, opening_weight_value: null, opening_weight_unit: null, opening_weight_basis: null, origin_evidence_reference: null, notes: null, created_by: USER, created_at: NOW, lifecycle_state: 'ACTIVE', operational_inception_at: '2026-08-01T09:00:00.000Z', is_operational_as_of_now: true },
    { id: 'ls-cohort-4', organization_id: ORG, project_id: LS, herd_id: 'ls-herd-1', herd_name: 'قطيع التسمين', herd_reference: 'DEMO-UI-HERD-1', species: 'SHEEP', purpose: 'MEAT', initial_site_id: 'ls-site-1', initial_site_name: 'عنبر التسمين ١', cohort_reference: 'DEMO-UI-C-004', origin_type: 'PURCHASED', origin_date: '2026-08-05', opening_headcount: 5, sex_composition: 'MIXED', breed_descriptor: null, opening_weight_value: null, opening_weight_unit: null, opening_weight_basis: null, origin_evidence_reference: null, notes: null, created_by: USER, created_at: NOW, lifecycle_state: 'ACTIVE', operational_inception_at: '2026-08-05T09:00:00.000Z', is_operational_as_of_now: true },
    { id: 'ls-cohort-5', organization_id: ORG, project_id: LS, herd_id: 'ls-herd-2', herd_name: 'قطيع الإكاثر', herd_reference: 'DEMO-UI-HERD-2', species: 'SHEEP', purpose: 'BREEDING', initial_site_id: 'ls-site-1', initial_site_name: 'عنبر التسمين ١', cohort_reference: 'DEMO-UI-C-005', origin_type: 'BORN', origin_date: '2026-08-25', opening_headcount: 0, sex_composition: null, breed_descriptor: null, opening_weight_value: null, opening_weight_unit: null, opening_weight_basis: null, origin_evidence_reference: null, notes: null, created_by: USER, created_at: NOW, lifecycle_state: 'ACTIVE', operational_inception_at: '2026-08-25T09:00:00.000Z', is_operational_as_of_now: true },
  ],
  livestock_cohort_timeline_read: [
    { id: 'ls-tl-1', organization_id: ORG, project_id: LS, cohort_id: COH1, previous_state: null, new_state: 'PLANNED', reason: 'إنشاء الدفعة', evidence_reference: null, changed_by: USER, changed_at: '2026-07-01T09:00:00.000Z' },
    { id: 'ls-tl-2', organization_id: ORG, project_id: LS, cohort_id: COH1, previous_state: 'PLANNED', new_state: 'ACTIVE', reason: 'بدء التشغيل', evidence_reference: null, changed_by: USER, changed_at: '2026-07-02T09:00:00.000Z' },
    { id: 'ls-tl-3', organization_id: ORG, project_id: LS, cohort_id: 'ls-cohort-2', previous_state: null, new_state: 'PLANNED', reason: 'دفعة مواليد', evidence_reference: null, changed_by: USER, changed_at: '2026-08-20T09:00:00.000Z' },
    { id: 'ls-tl-4', organization_id: ORG, project_id: LS, cohort_id: 'ls-cohort-2', previous_state: 'PLANNED', new_state: 'ACTIVE', reason: 'تفعيل المواليد', evidence_reference: null, changed_by: USER, changed_at: '2026-08-20T09:00:00.000Z' },
  ],
  livestock_cohort_quantity_rollforward: [
    { cohort_id: COH1, organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', opening_headcount: 20, births: 0, mortality: 2, split_in: 0, split_out: 0, merge_in: 0, merge_out: 0, quantity_increase: 0, quantity_decrease: 2, current_quantity: 18 },
    { cohort_id: 'ls-cohort-2', organization_id: ORG, project_id: LS, cohort_reference: 'مواليد DEMO-UI-002', opening_headcount: 0, births: 3, mortality: 0, split_in: 0, split_out: 0, merge_in: 0, merge_out: 0, quantity_increase: 3, quantity_decrease: 0, current_quantity: 3 },
    { cohort_id: 'ls-cohort-3', organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-C-003', opening_headcount: 0, births: 0, mortality: 1, split_in: 0, split_out: 0, merge_in: 0, merge_out: 0, quantity_increase: 0, quantity_decrease: 1, current_quantity: 0 },
    { cohort_id: 'ls-cohort-4', organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-C-004', opening_headcount: 5, births: 0, mortality: 9, split_in: 0, split_out: 0, merge_in: 0, merge_out: 0, quantity_increase: 0, quantity_decrease: 9, current_quantity: 0 },
    { cohort_id: 'ls-cohort-5', organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-C-005', opening_headcount: 0, births: 0, mortality: 0, split_in: 0, split_out: 0, merge_in: 0, merge_out: 0, quantity_increase: 0, quantity_decrease: 0, current_quantity: 0 },
  ],
  livestock_cohort_mortality_rate_read: [
    { cohort_id: COH1, organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', opening_headcount: 20, births: 0, split_in: 0, merge_in: 0, mortality_quantity: 2, quantity_basis: 20, rate_status: 'OK' },
    { cohort_id: 'ls-cohort-2', organization_id: ORG, project_id: LS, cohort_reference: 'مواليد DEMO-UI-002', opening_headcount: 0, births: 3, split_in: 0, merge_in: 0, mortality_quantity: 1, quantity_basis: 3, rate_status: 'OK' },
    { cohort_id: 'ls-cohort-3', organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-C-003', opening_headcount: 0, births: 0, split_in: 0, merge_in: 0, mortality_quantity: 1, quantity_basis: 0, rate_status: 'BASIS_MISSING' },
    { cohort_id: 'ls-cohort-4', organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-C-004', opening_headcount: 5, births: 0, split_in: 0, merge_in: 0, mortality_quantity: 9, quantity_basis: 5, rate_status: 'BASIS_BELOW_MORTALITY' },
    { cohort_id: 'ls-cohort-5', organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-C-005', opening_headcount: 0, births: 0, split_in: 0, merge_in: 0, mortality_quantity: 0, quantity_basis: 0, rate_status: 'NO_BASIS' },
  ],
  livestock_medicine_products_read: [
    { id: 'ls-vac-1', organization_id: ORG, project_id: LS, product_reference: 'DEMO-UI-VAC-1', name: 'لقاح الحمى القلاعية', product_kind: 'VACCINE', active_ingredient: null, default_withdrawal_days: 21, notes: null, created_at: NOW },
    { id: 'ls-med-1', organization_id: ORG, project_id: LS, product_reference: 'DEMO-UI-MED-1', name: 'مضاد حيوي تنفسي', product_kind: 'MEDICINE', active_ingredient: 'أوكسي تتراسيكلين', default_withdrawal_days: 5, notes: null, created_at: NOW },
  ],
  livestock_animals_read: [
    { id: 'ls-animal-1', organization_id: ORG, project_id: LS, cohort_id: 'ls-cohort-2', cohort_reference: 'مواليد DEMO-UI-002', identifier_type: 'EAR_TAG', identifier_value: 'DEMO-UI-EG-1001', sex: 'FEMALE', birth_date: '2026-08-20', breed_descriptor: null, identified_at: '2026-08-21T09:00:00.000Z', evidence_reference: null, notes: null, identity_status: 'IDENTIFIED', identification_quantity_effect: 0, recorded_at: NOW },
  ],
  livestock_health_events_read: [
    { id: 'ls-he-an2', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', animal_id: 'an2', animal_identifier: '102', event_type: 'TREATMENT', condition_classification: null, condition_name: null, product_name: 'مضاد حيوي', effective_at: '2026-12-02T08:00:00.000Z', withdrawal_ends_at: '2026-12-09T00:00:00.000Z', withdrawal_status: 'ACTIVE' },
    { id: 'ls-he-an1', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', animal_id: '55555555-5555-4555-8555-555555555501', animal_identifier: '101', event_type: 'VACCINATION', condition_classification: null, condition_name: null, product_name: 'تحصين الجدري', effective_at: '2026-11-20T08:00:00.000Z', withdrawal_ends_at: null, withdrawal_status: null },
    { id: 'ls-he-1', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', animal_id: null, animal_identifier: null, event_type: 'VACCINATION', condition_classification: null, condition_name: null, medicine_product_id: 'ls-vac-1', product_reference: 'DEMO-UI-VAC-1', product_name: 'لقاح الحمى القلاعية', dose_quantity: '1.000', dose_unit: 'DOSE', administration_route: 'INJECTION', effective_at: '2026-08-25T08:00:00.000Z', practitioner_name: 'د. سامي', withdrawal_period_days: 21, withdrawal_ends_at: '2026-09-15T08:00:00.000Z', withdrawal_status: 'ENDED', evidence_reference: 'سجل التطعيم', notes: null, recorded_at: NOW },
    { id: 'ls-he-2', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', animal_id: null, animal_identifier: null, event_type: 'DIAGNOSIS', condition_classification: 'RESPIRATORY', condition_name: 'التهاب رئوي بسيط', medicine_product_id: null, product_reference: null, product_name: null, dose_quantity: null, dose_unit: null, administration_route: null, effective_at: '2026-08-28T08:00:00.000Z', practitioner_name: 'د. سامي', withdrawal_period_days: null, withdrawal_ends_at: null, withdrawal_status: 'NONE', evidence_reference: null, notes: null, recorded_at: NOW },
  ],
  livestock_reproduction_events_read: [
    { id: 'ls-rep-1', organization_id: ORG, project_id: LS, cohort_id: 'ls-cohort-2', cohort_reference: 'مواليد DEMO-UI-002', subject_animal_id: 'ls-animal-1', subject_animal_identifier: 'DEMO-UI-EG-1001', event_type: 'HEAT', subject_count: 3, service_method: null, pregnancy_status: null, expected_birth_date: null, observed_live_birth_count: null, stillbirth_count: null, birth_quantity_effect: null, birth_quantity_event_id: null, offspring_cohort_id: null, offspring_cohort_reference: null, offspring_birth_event_id: null, affects_authoritative_quantity: false, weaned_count: null, dam_identifier: null, sire_identifier: null, effective_at: '2026-08-22T08:00:00.000Z', performed_by_name: 'مشرف التكاثر', evidence_reference: null, notes: null, recorded_at: NOW },
    { id: 'ls-rep-2', organization_id: ORG, project_id: LS, cohort_id: 'ls-cohort-2', cohort_reference: 'مواليد DEMO-UI-002', subject_animal_id: null, subject_animal_identifier: null, event_type: 'PREGNANCY_CHECK', subject_count: 2, service_method: null, pregnancy_status: 'POSITIVE', expected_birth_date: '2027-05-20', observed_live_birth_count: null, stillbirth_count: null, birth_quantity_effect: null, birth_quantity_event_id: null, offspring_cohort_id: null, offspring_cohort_reference: null, offspring_birth_event_id: null, affects_authoritative_quantity: false, weaned_count: null, dam_identifier: null, sire_identifier: null, effective_at: '2026-09-01T08:00:00.000Z', performed_by_name: 'د. سامي', evidence_reference: 'كشف حمل', notes: null, recorded_at: NOW },
    { id: 'ls-rep-3', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', subject_animal_id: null, subject_animal_identifier: null, event_type: 'BIRTH_OUTCOME', subject_count: 2, service_method: null, pregnancy_status: null, expected_birth_date: null, observed_live_birth_count: 3, stillbirth_count: 0, birth_quantity_effect: 'GF022_BIRTH', birth_quantity_event_id: null, offspring_cohort_id: 'ls-cohort-2', offspring_cohort_reference: 'مواليد DEMO-UI-002', offspring_birth_event_id: 'ls-qe-1', affects_authoritative_quantity: true, weaned_count: null, dam_identifier: null, sire_identifier: null, effective_at: '2026-08-20T08:00:00.000Z', performed_by_name: 'مشرف الولادة', evidence_reference: 'محضر ولادة', notes: null, recorded_at: NOW },
  ],
  livestock_health_due_items_read: [
    { id: 'ls-due-1', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', animal_id: null, animal_identifier: null, due_kind: 'BOOSTER', due_on: '2026-09-15', medicine_product_id: 'ls-vac-1', product_reference: 'DEMO-UI-VAC-1', product_name: 'لقاح الحمى القلاعية', source_health_event_id: 'ls-he-1', basis_reference: 'إعادة جرعة بعد التطعيم الأساسي', notes: null, closure_id: null, closure_kind: null, closed_on: null, closed_by_name: null, closure_health_event_id: null, closure_evidence_reference: null, closure_notes: null, due_status: 'OVERDUE', days_until_due: -6, recorded_at: NOW },
    { id: 'ls-due-2', organization_id: ORG, project_id: LS, cohort_id: 'ls-cohort-2', cohort_reference: 'مواليد DEMO-UI-002', animal_id: null, animal_identifier: null, due_kind: 'VACCINATION', due_on: '2026-09-21', medicine_product_id: 'ls-vac-1', product_reference: 'DEMO-UI-VAC-1', product_name: 'لقاح الحمى القلاعية', source_health_event_id: null, basis_reference: 'بروتوكول تحصين المواليد', notes: null, closure_id: null, closure_kind: null, closed_on: null, closed_by_name: null, closure_health_event_id: null, closure_evidence_reference: null, closure_notes: null, due_status: 'DUE_TODAY', days_until_due: 0, recorded_at: NOW },
    { id: 'ls-due-3', organization_id: ORG, project_id: LS, cohort_id: 'ls-cohort-2', cohort_reference: 'مواليد DEMO-UI-002', animal_id: null, animal_identifier: null, due_kind: 'DRY_OFF', due_on: '2027-03-01', medicine_product_id: null, product_reference: null, product_name: null, source_health_event_id: null, basis_reference: 'تجفيف قبل الولادة المتوقعة', notes: null, closure_id: null, closure_kind: null, closed_on: null, closed_by_name: null, closure_health_event_id: null, closure_evidence_reference: null, closure_notes: null, due_status: 'UPCOMING', days_until_due: 161, recorded_at: NOW },
    { id: 'ls-due-4', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', animal_id: null, animal_identifier: null, due_kind: 'VACCINATION', due_on: '2026-08-25', medicine_product_id: 'ls-vac-1', product_reference: 'DEMO-UI-VAC-1', product_name: 'لقاح الحمى القلاعية', source_health_event_id: null, basis_reference: 'التحصين الدوري', notes: null, closure_id: 'ls-cl-1', closure_kind: 'COMPLETED', closed_on: '2026-08-25', closed_by_name: 'د. سامي', closure_health_event_id: 'ls-he-1', closure_evidence_reference: 'سجل التطعيم', closure_notes: null, due_status: 'COMPLETED', days_until_due: -27, recorded_at: NOW },
  ],
  livestock_feed_items_read: [
    { id: 'ls-feed-1', organization_id: ORG, project_id: LS, item_reference: 'DEMO-UI-FEED-1', name: 'علف تسمين مركز', feed_category: 'CONCENTRATE', issue_unit: 'KG', notes: null, created_at: NOW },
  ],
  livestock_feed_issues_read: [
    { id: 'ls-fi-1', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', feed_item_id: 'ls-feed-1', item_reference: 'DEMO-UI-FEED-1', feed_item_name: 'علف تسمين مركز', feed_category: 'CONCENTRATE', quantity: '1250.000', unit: 'KG', effective_at: '2026-09-01T07:00:00.000Z', feeding_period_start: '2026-08-01', feeding_period_end: '2026-09-01', issued_by_name: 'مشرف العنبر', evidence_reference: 'أمر صرف', notes: null, recorded_at: NOW },
  ],
  livestock_feed_conversion_metrics: [
    { cohort_id: COH1, organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', previous_weight_event_id: null, previous_weight_at: null, latest_weight_event_id: null, latest_weight_at: null, feed_quantity_kg: null, weight_gain_kg: null, fcr: null, metric_status: 'INSUFFICIENT_WEIGHT_EVENTS' },
  ],
  s7_pilot_acceptance_report_read: [
    { project_id: RE, organization_id: ORG, reporting_currency: 'EGP', posted_opening_imports: 1, opening_import_rejected_rows: 0, opening_control_totals_match: true, reconciliation_checkpoints: 2, reconciliation_non_zero_variances: 0, reconciliation_max_abs_variance_minor_units: '0', unresolved_exceptions: 0, unresolved_critical_exceptions: 0, unreconciled_bank_statement_lines: 3, unbalanced_journal_batches: 0, end_to_end_result: 'PASS', backup_restore_result: 'NOT_RUN', access_revocation_result: 'PASS', uat_total_tasks: 0, uat_accepted_tasks: 0, uat_rejected_tasks: 0, human_uat_status: 'NOT_STARTED' },
  ],
  // --- Livestock farm report (synthetic, DEMO-UI-LS) ----------------------
  // Two batches: one open fattening cohort with December activity, one closed
  // breeding cohort whose result to date is negative. Enough to exercise the
  // period filter, the gain guards, and the money-by-currency cells.
  livestock_cohort_results_read: [
    { cohort_id: COH1, organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', herd_name: 'قطيع التسمين', species: 'SHEEP', purpose: 'MEAT', lifecycle_state: 'ACTIVE', opening_headcount: 0, births: 2, purchase_in: 22, split_in: 0, merge_in: 0, mortality: 2, sale_out: 4, split_out: 0, merge_out: 0, unsold_live_quantity: 18, sale_count: 1, recognized_revenue_minor_units: '4400000', cash_collected_minor_units: '4400000', receivable_outstanding_minor_units: '0', attributed_operating_cost_minor_units: '3950000', acquisition_attributed_cost_minor_units: '14960000', operating_result_to_date_minor_units: '450000', currency: 'EGP', realized_average_selling_price_minor_units: '1100000', unsold_live_quantity_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY', biological_asset_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY', cogs_status: 'NOT_GUESSED', closed_by: null, closed_at: null, close_reason: null },
    { cohort_id: COH2, organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-LS-B2', herd_name: 'قطيع الإكثار', species: 'SHEEP', purpose: 'BREEDING', lifecycle_state: 'CLOSED', opening_headcount: 30, births: 0, purchase_in: 30, split_in: 0, merge_in: 0, mortality: 0, sale_out: 30, split_out: 0, merge_out: 0, unsold_live_quantity: 0, sale_count: 1, recognized_revenue_minor_units: '32000000', cash_collected_minor_units: '28000000', receivable_outstanding_minor_units: '4000000', attributed_operating_cost_minor_units: '1500000', acquisition_attributed_cost_minor_units: '24000000', operating_result_to_date_minor_units: '30500000', currency: 'EGP', realized_average_selling_price_minor_units: '1066667', unsold_live_quantity_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY', biological_asset_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY', cogs_status: 'NOT_GUESSED', closed_by: USER, closed_at: '2026-11-20T09:00:00.000Z', close_reason: 'اكتملت دورة البيع' },
  ],
  livestock_quantity_events_read: [
    { id: 'lq1', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', event_type: 'BIRTH', event_label: 'ولادات', direction: 1, quantity: 2, signed_quantity: 2, effective_at: '2026-12-01T07:00:00.000Z', is_effective_as_of_now: true, operation_id: null, cause_category: null, cause_detail: null, disposal_method: null, evidence_reference: 'DEMO-UI-EV-1', notes: null, recorded_by: USER, recorded_at: '2026-12-01T08:00:00.000Z' },
    { id: 'lq2', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', event_type: 'MORTALITY', event_label: 'نفوق', direction: -1, quantity: 2, signed_quantity: -2, effective_at: '2026-12-01T09:00:00.000Z', is_effective_as_of_now: true, operation_id: null, cause_category: 'DISEASE', cause_detail: 'التهاب رئوي', disposal_method: 'BURIAL', evidence_reference: 'DEMO-UI-EV-2', notes: null, recorded_by: USER, recorded_at: '2026-12-01T10:00:00.000Z' },
    { id: 'lq3', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', event_type: 'SALE_OUT', event_label: 'صادر بيع', direction: -1, quantity: 4, signed_quantity: -4, effective_at: '2026-12-01T12:00:00.000Z', is_effective_as_of_now: true, operation_id: null, cause_category: null, cause_detail: null, disposal_method: null, evidence_reference: 'DEMO-UI-EV-3', notes: null, recorded_by: USER, recorded_at: '2026-12-01T13:00:00.000Z' },
    { id: 'lq5', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', event_type: 'SLAUGHTER', event_label: 'ذبح', direction: -1, quantity: 2, signed_quantity: -2, effective_at: '2026-12-04T08:00:00.000Z', is_effective_as_of_now: true, operation_id: null, cause_category: null, cause_detail: null, disposal_method: null, evidence_reference: 'DEMO-UI-EV-5', notes: null, recorded_by: USER, recorded_at: '2026-12-04T08:30:00.000Z' },
    { id: 'lq4', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', event_type: 'PURCHASE_IN', event_label: 'شراء / إضافة خارجية', direction: 1, quantity: 22, signed_quantity: 22, effective_at: '2026-10-05T07:00:00.000Z', is_effective_as_of_now: true, operation_id: null, cause_category: null, cause_detail: null, disposal_method: null, evidence_reference: 'DEMO-UI-EV-4', notes: null, recorded_by: USER, recorded_at: '2026-10-05T08:00:00.000Z' },
  ],
  // ---- GF-030 preview: batch money (synthetic; same shape as the read models) ----
  livestock_batch_money_read: [
    { cohort_id: COH1, organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', currency: 'EGP',
      money_in_minor_units: '15000000', withdrawals_minor_units: '2000000', partner_count: 2,
      expenses_minor_units: '30000000', revenue_recognized_minor_units: '54000000', revenue_collected_minor_units: '48000000',
      receivable_minor_units: '6000000', bookings_delivered_minor_units: '4500000', booking_revenue_minor_units: '4500000',
      open_bookings: 2, cash_balance_minor_units: '33000000', result_minor_units: '24000000', return_bps: 16000, margin_bps: 4444,
      live_heads: 18, sold_heads: 9, animal_kind: 'SHEEP', opened_on: '2026-08-01', planned_close_on: '2027-01-15',
      cycle_status: 'RUNNING', closed_at: null, sold_weight_kg: 230, cost_per_kg_sold_minor_units: 7200, price_per_kg_minor_units: 19565 },
  ],
  livestock_batch_partners_read: [
    { partner_id: 'bp1', organization_id: ORG, project_id: LS, cohort_id: COH1, legal_name: 'DEMO-UI شريك ممول', partner_role: 'FINANCIER', share_basis: 'PRO_RATA', share_bps: null, joined_on: '2026-09-01', currency: 'EGP', paid_in_minor_units: '10000000', drawn_minor_units: '2000000', money_entries: 2, share_minor_units: null, net_due_minor_units: null, closed_at: null },
    { partner_id: 'bp2', organization_id: ORG, project_id: LS, cohort_id: COH1, legal_name: 'DEMO-UI شريك مشغّل', partner_role: 'OPERATOR', share_basis: 'FIXED_REVENUE', share_bps: 1000, joined_on: '2026-09-03', currency: 'EGP', paid_in_minor_units: '5000000', drawn_minor_units: '0', money_entries: 1, share_minor_units: null, net_due_minor_units: null, closed_at: null },
  ],
  livestock_batch_expenses_read: [
    { organization_id: ORG, project_id: LS, cohort_id: COH1, currency: 'EGP', cost_category: 'ACQUISITION', amount_minor_units: '15000000', attribution_count: 1 },
    { organization_id: ORG, project_id: LS, cohort_id: COH1, currency: 'EGP', cost_category: 'FEED', amount_minor_units: '10000000', attribution_count: 3 },
    { organization_id: ORG, project_id: LS, cohort_id: COH1, currency: 'EGP', cost_category: 'HEALTH', amount_minor_units: '1500000', attribution_count: 1 },
    { organization_id: ORG, project_id: LS, cohort_id: COH1, currency: 'EGP', cost_category: 'LABOR', amount_minor_units: '3500000', attribution_count: 2 },
  ],
  livestock_animal_cost_read: [
    { animal_id: 'an1', organization_id: ORG, project_id: LS, cohort_id: COH1, owner_number: '101', animal_status: 'ACTIVE', total_heads: 28, productive_heads: 27, dead_heads: 1,
      batch_cost_minor_units: '30000000', acquisition_cost_minor_units: '15000000', feed_cost_minor_units: '10000000', health_cost_minor_units: '1500000',
      labour_utilities_cost_minor_units: '3500000', other_cost_minor_units: '0', head_cost_minor_units: 1111111, loss_share_minor_units: 41152,
      carcass_weight_per_head_kg: '230', selling_price_per_head_minor_units: 6000000, margin_per_head_minor_units: 4888889 },
  ],
  livestock_booking_recognitions: [],
  // ---- GF-029 preview: animal register, slaughter, bookings ------------
  livestock_animal_register_read: [
    { animal_id: '55555555-5555-4555-8555-555555555501', project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', species: 'SHEEP', owner_number: '101', identifier_normalized: '101', sex: 'MALE', entry_date: '2026-07-01', entry_weight_kg: '220', status: 'ACTIVE', exit_on: null, slaughter_event_id: null },
    { animal_id: 'an2', project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', species: 'SHEEP', owner_number: '102', identifier_normalized: '102', sex: 'FEMALE', entry_date: '2026-07-01', entry_weight_kg: '215.5', status: 'ACTIVE', exit_on: null, slaughter_event_id: null },
    { animal_id: 'an3', project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', species: 'SHEEP', owner_number: '103', identifier_normalized: '103', sex: 'MALE', entry_date: '2026-07-02', entry_weight_kg: '230', status: 'SLAUGHTERED', exit_on: '2026-12-04', slaughter_event_id: 'se1' },
    { animal_id: 'an4', project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', species: 'SHEEP', owner_number: '104', identifier_normalized: '104', sex: 'MALE', entry_date: '2026-07-02', entry_weight_kg: '228', status: 'SLAUGHTERED', exit_on: '2026-12-04', slaughter_event_id: 'se1' },
    { animal_id: 'an5', project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', species: 'SHEEP', owner_number: '105', identifier_normalized: '105', sex: 'FEMALE', entry_date: '2026-07-03', entry_weight_kg: '210', status: 'DEAD', exit_on: '2026-11-15', slaughter_event_id: null },
    { animal_id: 'an6', project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', species: 'SHEEP', owner_number: '106', identifier_normalized: '106', sex: 'MALE', entry_date: '2026-07-03', entry_weight_kg: '225', status: 'SOLD', exit_on: '2026-11-20', slaughter_event_id: null },
  ],
  livestock_slaughter_bookings_read: [
    { id: 'bk1', project_id: LS, customer_name: 'أحمد محمود', portion: 'HALF', booked_on: '2026-12-04', pricing_basis: 'PER_PORTION', price_minor_units: '4500000', deposit_minor_units: '1000000', currency: 'EGP', status: 'DELIVERED', slaughter_event_id: 'se1', target_weight_kg: '230.000', remaining_weight_kg: '0.000', allocated_events: 1, allocated_weight_kg: '230', allocated_at: '2026-12-04T08:00:00.000Z', delivered_on: '2026-12-04', delivered_weight_kg: '230', total_minor_units: '4500000', remaining_minor_units: '3500000', canceled_on: null, cancel_reason: null, deposit_disposition: null, deposit_disposition_note: null, notes: null, created_at: '2026-12-03T10:00:00.000Z', needed_units: 2, allocated_units: 2, allocated_weight_total_kg: '230', delivered_units: 2 },
    { id: 'bk2', project_id: LS, customer_name: 'محمد السيد', portion: 'QUARTER', booked_on: '2026-12-04', pricing_basis: 'PER_KG', price_minor_units: '32000', deposit_minor_units: '0', currency: 'EGP', status: 'ALLOCATED', slaughter_event_id: 'se1', target_weight_kg: '115.000', remaining_weight_kg: '0.000', allocated_events: 1, allocated_weight_kg: '115', allocated_at: '2026-12-04T08:00:00.000Z', delivered_on: null, delivered_weight_kg: null, total_minor_units: null, remaining_minor_units: null, canceled_on: null, cancel_reason: null, deposit_disposition: null, deposit_disposition_note: null, notes: null, created_at: '2026-12-03T11:00:00.000Z', needed_units: 1, allocated_units: 1, allocated_weight_total_kg: '115', delivered_units: 0 },
    { id: 'bk6', project_id: LS, customer_name: 'إبراهيم فتحي', portion: 'HALF', booked_on: '2026-12-04', pricing_basis: 'PER_KG', price_minor_units: '31000', deposit_minor_units: '500000', currency: 'EGP', status: 'PARTIAL', slaughter_event_id: 'se1', target_weight_kg: '116.000', remaining_weight_kg: '58.000', allocated_events: 1, allocated_weight_kg: '58.000', allocated_at: '2026-12-05T08:00:00.000Z', delivered_on: null, delivered_weight_kg: null, total_minor_units: null, remaining_minor_units: null, customer_phone: '01112345678', customer_address: 'ميدان المحطة، المنصورة', wanted_on: null, amendment_count: 1, canceled_on: null, cancel_reason: null, deposit_disposition: null, deposit_disposition_note: null, notes: null, created_at: '2026-12-04T07:00:00.000Z' },
    { id: 'bk3', project_id: LS, customer_name: 'حسن علي', portion: 'WHOLE', booked_on: '2026-12-05', pricing_basis: 'PER_KG', price_minor_units: '31500', deposit_minor_units: '500000', currency: 'EGP', status: 'OPEN', slaughter_event_id: null, target_weight_kg: null, remaining_weight_kg: '0.000', allocated_events: 0, allocated_weight_kg: null, allocated_at: null, delivered_on: null, delivered_weight_kg: null, total_minor_units: null, remaining_minor_units: null, customer_phone: '01012345678', customer_address: 'شارع الجيش، المنصورة', wanted_on: '2026-12-24', amendment_count: 0, canceled_on: null, cancel_reason: null, deposit_disposition: null, deposit_disposition_note: null, notes: null, created_at: '2026-12-04T09:00:00.000Z', needed_units: 4, allocated_units: 2, allocated_weight_total_kg: '115', delivered_units: 0 },
    { id: 'bk4', project_id: LS, customer_name: 'كريم فؤاد', portion: 'QUARTER', booked_on: '2026-12-05', pricing_basis: 'PER_PORTION', price_minor_units: '1150000', deposit_minor_units: '0', currency: 'EGP', status: 'OPEN', slaughter_event_id: null, target_weight_kg: null, remaining_weight_kg: '0.000', allocated_events: 0, allocated_weight_kg: null, allocated_at: null, delivered_on: null, delivered_weight_kg: null, total_minor_units: null, remaining_minor_units: null, canceled_on: null, cancel_reason: null, deposit_disposition: null, deposit_disposition_note: null, notes: null, created_at: '2026-12-04T09:30:00.000Z', needed_units: 1, allocated_units: 0, allocated_weight_total_kg: '0', delivered_units: 0 },
    { id: 'bk5', project_id: LS, customer_name: 'سامي رمزي', portion: 'HALF', booked_on: '2026-12-03', pricing_basis: 'PER_PORTION', price_minor_units: '2300000', deposit_minor_units: '200000', currency: 'EGP', status: 'CANCELED', slaughter_event_id: null, target_weight_kg: null, remaining_weight_kg: '0.000', allocated_events: 0, allocated_weight_kg: null, allocated_at: null, delivered_on: null, delivered_weight_kg: null, total_minor_units: null, remaining_minor_units: null, canceled_on: '2026-12-03', cancel_reason: 'العميل اعتذر', deposit_disposition: 'RETURN_TO_CUSTOMER', deposit_disposition_note: 'رجّعنا له العربون كاش', notes: null, created_at: '2026-12-02T08:00:00.000Z', needed_units: 2, allocated_units: 0, allocated_weight_total_kg: '0', delivered_units: 0 },
  ],
  livestock_slaughter_events_read: [
    { id: 'se1', project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', effective_at: '2026-12-04T08:00:00.000Z', heads: 2, total_weight_kg: '460', weight_basis: 'CARCASS', capacity_units: 8, allocated_units: 7, unallocated_units: 1, animal_count: 2, notes: null, allocated_weight_kg: '402.500', available_weight_kg: '57.500', live_weight_kg: '690' },
    { id: 'se2', project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', effective_at: '2026-12-05T08:00:00.000Z', heads: 1, total_weight_kg: '232', weight_basis: 'CARCASS', capacity_units: 4, allocated_units: 2, unallocated_units: 2, animal_count: 1, notes: null, allocated_weight_kg: '116.000', available_weight_kg: '116.000', live_weight_kg: null },
  ],
  livestock_animal_cost_read: [
    { animal_id: '55555555-5555-4555-8555-555555555501', project_id: LS, head_cost_minor_units: '1850000' },
    { animal_id: 'an2', project_id: LS, head_cost_minor_units: '1850000' },
    { animal_id: 'an3', project_id: LS, head_cost_minor_units: '1850000' },
    { animal_id: 'an4', project_id: LS, head_cost_minor_units: '1850000' },
    { animal_id: 'an5', project_id: LS, head_cost_minor_units: '1850000' },
    { animal_id: 'an6', project_id: LS, head_cost_minor_units: '1850000' },
  ],
  livestock_animal_totals_read: [
    { organization_id: ORG, project_id: LS, total_animals: 6, active_animals: 2, sold_animals: 1, slaughtered_animals: 2, dead_animals: 1 },
  ],
  livestock_booking_totals_read: [
    { organization_id: ORG, project_id: LS, currency: 'EGP', booking_count: 5, deposit_minor_units: '1200000', delivered_total_minor_units: '4500000', delivered_remaining_minor_units: '4000000' },
  ],
  livestock_batch_partners_read: [
    { partner_id: 'bp1', project_id: LS, legal_name: 'DEMO-UI شريك أ', currency: 'EGP', paid_in_minor_units: '60000000', drawn_minor_units: '0', share_minor_units: null },
    { partner_id: 'bp2', project_id: LS, legal_name: 'DEMO-UI شريك ب', currency: 'EGP', paid_in_minor_units: '40000000', drawn_minor_units: '5000000', share_minor_units: null },
  ],
  livestock_partner_totals_read: [
    { organization_id: ORG, project_id: LS, currency: 'EGP', partner_count: 2, paid_in_minor_units: '100000000', drawn_minor_units: '5000000', share_minor_units: '0' },
  ],
  livestock_expense_by_category_read: [
    { organization_id: ORG, project_id: LS, currency: 'EGP', cost_category: 'FEED', amount_minor_units: '3000000', entry_count: 2 },
    { organization_id: ORG, project_id: LS, currency: 'EGP', cost_category: 'ACQUISITION', amount_minor_units: '5200000', entry_count: 1 },
    { organization_id: ORG, project_id: LS, currency: 'EGP', cost_category: 'HEALTH', amount_minor_units: '450000', entry_count: 3 },
    { organization_id: ORG, project_id: LS, currency: 'EGP', cost_category: 'LABOR', amount_minor_units: '900000', entry_count: 1 },
    { organization_id: ORG, project_id: LS, currency: 'EGP', cost_category: 'TRANSPORT', amount_minor_units: '150000', entry_count: 1 },
  ],
  livestock_expense_totals_read: [
    { organization_id: ORG, project_id: LS, currency: 'EGP', total_minor_units: '9700000', entry_count: 8 },
  ],
  livestock_head_weight_series_read: [
    { project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', effective_at: '2026-10-05T07:00:00.000Z', head_weight_kg: '212.0' },
    { project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', effective_at: '2026-10-20T07:00:00.000Z', head_weight_kg: '231.5' },
    { project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', effective_at: '2026-11-05T07:00:00.000Z', head_weight_kg: '252.0' },
    { project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', effective_at: '2026-11-20T07:00:00.000Z', head_weight_kg: '270.5' },
    { project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', effective_at: '2026-12-04T07:00:00.000Z', head_weight_kg: '289.0' },
  ],
  livestock_head_cost_vs_price_read: [
    { project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', currency: 'EGP', head_cost_minor_units: '1850000', sale_price_minor_units: '2400000' },
    { project_id: LS, cohort_reference: 'DEMO-UI-LS-B2', currency: 'EGP', head_cost_minor_units: '1166667', sale_price_minor_units: '1066667' },
  ],
  livestock_batch_money_read: [
    { project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', currency: 'EGP', revenue_recognized_minor_units: '9600000', expenses_minor_units: '8000000' },
    { project_id: LS, cohort_reference: 'DEMO-UI-LS-B2', currency: 'EGP', revenue_recognized_minor_units: '32000000', expenses_minor_units: '35000000' },
  ],
  'rpc/list_landing_bookings': [
    { id: 'lb1', name: 'الحاج سالم عبد العال', phone: '01001234567', portion: 'ربع', delivery_date: '2026-12-20', note: 'عايز التسليم من المزرعة', created_at: '2026-12-05T09:15:00.000Z' },
    { id: 'lb2', name: 'أم كريم', phone: '01223456789', portion: 'نصف', delivery_date: '2026-12-27', note: null, created_at: '2026-12-05T10:02:00.000Z' },
  ],
  livestock_weight_events_read: [
    { id: 'lw1', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', effective_at: '2026-12-02T07:00:00.000Z', method: 'COHORT_TOTAL', weight_value: '810', weight_unit: 'KG', value_meaning: 'COHORT_TOTAL_MEASURED', is_estimate: false, measured_animal_count: 18, sample_size: null, confidence_level: 'HIGH', evidence_reference: 'DEMO-UI-W-1', notes: null, recorded_by: USER, recorded_at: '2026-12-02T08:00:00.000Z' },
    { id: 'lw2', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', effective_at: '2026-12-04T07:00:00.000Z', method: 'COHORT_TOTAL', weight_value: '814', weight_unit: 'KG', value_meaning: 'COHORT_TOTAL_MEASURED', is_estimate: false, measured_animal_count: 18, sample_size: null, confidence_level: 'HIGH', evidence_reference: 'DEMO-UI-W-2', notes: null, recorded_by: USER, recorded_at: '2026-12-04T08:00:00.000Z' },
  ],
  livestock_feed_issues_read: [
    { id: 'lf1', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', feed_item_id: 'fi1', item_reference: 'DEMO-UI-FEED-1', feed_item_name: 'علف تسمين', feed_category: 'CONCENTRATE', quantity: '1200', unit: 'KG', effective_at: '2026-12-02T06:00:00.000Z', feeding_period_start: null, feeding_period_end: null, issued_by_name: 'مسؤول الحظيرة', evidence_reference: 'DEMO-UI-F-1', notes: null, recorded_at: '2026-12-02T06:30:00.000Z', unit_price_minor_units: 1500, issued_value_minor_units: 1800000, currency: 'EGP', source_journal_line_id: 'jl1', cost_attribution_id: 'lca1', cost_attribution_active: true },
    { id: 'lf2', organization_id: ORG, project_id: LS, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', feed_item_id: 'fi1', item_reference: 'DEMO-UI-FEED-1', feed_item_name: 'علف تسمين', feed_category: 'CONCENTRATE', quantity: '900', unit: 'KG', effective_at: '2026-12-03T06:00:00.000Z', feeding_period_start: null, feeding_period_end: null, issued_by_name: 'مسؤول الحظيرة', evidence_reference: 'DEMO-UI-F-2', notes: null, recorded_at: '2026-12-03T06:30:00.000Z', unit_price_minor_units: 1333, issued_value_minor_units: 1199700, currency: 'EGP', source_journal_line_id: 'jl2', cost_attribution_id: 'lca2', cost_attribution_active: true },
  ],
  livestock_feed_items_read: [
    { id: 'fi1', organization_id: ORG, project_id: LS, item_reference: 'DEMO-UI-FEED-1', name: 'علف تسمين', feed_category: 'CONCENTRATE', issue_unit: 'KG', notes: null, created_at: '2026-10-01T08:00:00.000Z' },
  ],
  livestock_cohort_cost_sources_read: [
    { source_journal_line_id: 'jl1', organization_id: ORG, project_id: LS, batch_id: 'jb1', cost_obligation_id: 'lo1', description: 'علف تسمين — توريد ديسمبر', transaction_date: '2026-12-01', party_id: 'p1', posted_amount_minor_units: '1800000', currency: 'EGP', attributed_amount_minor_units: '1800000', available_amount_minor_units: '0', authoritative_source: 'FINANCE_CORE_POSTED_JOURNAL_LINE' },
    { source_journal_line_id: 'jl2', organization_id: ORG, project_id: LS, batch_id: 'jb2', cost_obligation_id: 'lo2', description: 'علف تسمين — توريد إضافي', transaction_date: '2026-12-03', party_id: 'p1', posted_amount_minor_units: '2400000', currency: 'EGP', attributed_amount_minor_units: '1200000', available_amount_minor_units: '1200000', authoritative_source: 'FINANCE_CORE_POSTED_JOURNAL_LINE' },
  ],
  livestock_cohorts_read: [
    { id: COH1, organization_id: ORG, project_id: LS, herd_id: 'h1', herd_name: 'قطيع التسمين', herd_reference: 'HERD-1', species: 'SHEEP', purpose: 'MEAT', initial_site_id: 's1', initial_site_name: 'عنبر ١', cohort_reference: 'DEMO-UI-LS-B1', origin_type: 'PURCHASED', origin_date: '2026-10-05', opening_headcount: 22, sex_composition: 'MIXED', breed_descriptor: null, opening_weight_value: null, opening_weight_unit: null, opening_weight_basis: null, origin_evidence_reference: null, notes: null, created_by: USER, created_at: '2026-10-05T08:00:00.000Z', lifecycle_state: 'ACTIVE', operational_inception_at: '2026-10-05T08:00:00.000Z', is_operational_as_of_now: true },
  ],
  livestock_cohort_quantity_rollforward: [
    { cohort_id: COH1, organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', opening_headcount: 22, births: 2, mortality: 2, split_in: 0, split_out: 0, merge_in: 0, merge_out: 0, quantity_increase: 24, quantity_decrease: 6, current_quantity: 18 },
  ],
  livestock_feed_cost_metrics: [
    { cohort_id: COH1, organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', currency: 'EGP', previous_weight_at: '2026-12-02T07:00:00.000Z', latest_weight_at: '2026-12-04T07:00:00.000Z', feed_quantity_kg: '27', weight_gain_kg: '4', feed_cost_minor_units: '40500', cost_per_kg_gain_minor_units: '10125', unvalued_issue_count: 0, mismatched_currency_count: 0, reversed_cost_count: 0, cost_status: 'AVAILABLE' },
    { cohort_id: COH2, organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-LS-B2', currency: 'EGP', previous_weight_at: null, latest_weight_at: null, feed_quantity_kg: null, weight_gain_kg: null, feed_cost_minor_units: null, cost_per_kg_gain_minor_units: null, unvalued_issue_count: 0, mismatched_currency_count: 0, reversed_cost_count: 0, cost_status: 'INSUFFICIENT_WEIGHT_EVENTS' },
  ],
  livestock_feed_conversion_metrics: [
    { cohort_id: COH1, organization_id: ORG, project_id: LS, cohort_reference: 'DEMO-UI-LS-B1', previous_weight_event_id: 'lw1', previous_weight_at: '2026-12-02T07:00:00.000Z', latest_weight_event_id: 'lw2', latest_weight_at: '2026-12-04T07:00:00.000Z', feed_quantity_kg: '27', weight_gain_kg: '4', fcr: '6.7500', metric_status: 'AVAILABLE' },
  ],
  livestock_cohort_cost_attributions_read: [
    { id: 'lca1', organization_id: ORG, project_id: LS, cohort_id: COH1, source_journal_line_id: 'jl1', source_journal_batch_id: 'jb1', obligation_id: 'lo1', source_description: 'علف تسمين — توريد ديسمبر', source_transaction_date: '2026-12-01', attributed_amount_minor_units: '1800000', currency: 'EGP', cost_category: 'FEED', policy_reference: 'سياسة تحميل تكلفة التشغيل', evidence_reference: 'DEMO-UI-C-1', reversal_of_attribution_id: null, is_active: true, recorded_by: USER, recorded_at: '2026-12-01T10:00:00.000Z', authoritative_source: 'FINANCE_CORE_POSTED_JOURNAL_LINE' },
    { id: 'lca2', organization_id: ORG, project_id: LS, cohort_id: COH1, source_journal_line_id: 'jl2', source_journal_batch_id: 'jb2', obligation_id: 'lo2', source_description: 'علف تسمين — توريد إضافي', source_transaction_date: '2026-12-03', attributed_amount_minor_units: '1200000', currency: 'EGP', cost_category: 'FEED', policy_reference: 'سياسة تحميل تكلفة التشغيل', evidence_reference: 'DEMO-UI-C-2', reversal_of_attribution_id: null, is_active: true, recorded_by: USER, recorded_at: '2026-12-03T10:00:00.000Z', authoritative_source: 'FINANCE_CORE_POSTED_JOURNAL_LINE' },
    { id: 'lca3', organization_id: ORG, project_id: LS, cohort_id: COH1, source_journal_line_id: 'jl3', source_journal_batch_id: 'jb3', obligation_id: 'lo3', source_description: 'علاج وتحصين', source_transaction_date: '2026-12-02', attributed_amount_minor_units: '350000', currency: 'EGP', cost_category: 'HEALTH', policy_reference: 'سياسة تحميل تكلفة التشغيل', evidence_reference: 'DEMO-UI-C-3', reversal_of_attribution_id: null, is_active: true, recorded_by: USER, recorded_at: '2026-12-02T11:00:00.000Z', authoritative_source: 'FINANCE_CORE_POSTED_JOURNAL_LINE' },
    { id: 'lca4', organization_id: ORG, project_id: LS, cohort_id: COH1, source_journal_line_id: 'jl4', source_journal_batch_id: 'jb4', obligation_id: 'lo4', source_description: 'عمالة الحظيرة', source_transaction_date: '2026-12-03', attributed_amount_minor_units: '600000', currency: 'EGP', cost_category: 'LABOR', policy_reference: 'سياسة تحميل تكلفة التشغيل', evidence_reference: 'DEMO-UI-C-4', reversal_of_attribution_id: null, is_active: true, recorded_by: USER, recorded_at: '2026-12-03T12:00:00.000Z', authoritative_source: 'FINANCE_CORE_POSTED_JOURNAL_LINE' },
    { id: 'lca5', organization_id: ORG, project_id: LS, cohort_id: COH2, source_journal_line_id: 'jl5', source_journal_batch_id: 'jb5', obligation_id: 'lo5', source_description: 'علف أغنام — نوفمبر', source_transaction_date: '2026-11-10', attributed_amount_minor_units: '1500000', currency: 'EGP', cost_category: 'FEED', policy_reference: 'سياسة تحميل تكلفة التشغيل', evidence_reference: 'DEMO-UI-C-5', reversal_of_attribution_id: null, is_active: true, recorded_by: USER, recorded_at: '2026-11-10T10:00:00.000Z', authoritative_source: 'FINANCE_CORE_POSTED_JOURNAL_LINE' },
  ],
  livestock_sales_read: [
    { sale_id: 'ls1', organization_id: ORG, project_id: LS, buyer_party_id: 'p1', buyer_name: 'شركة البناء الحديث', sale_reference: 'DEMO-UI-SALE-1', agreement_reference: null, sale_date: '2026-12-01', currency: 'EGP', terms: null, evidence_reference: 'DEMO-UI-S-1', state: 'RECOGNIZED', control_state: 'SETTLED', prepared_by: USER, prepared_at: '2026-12-01T13:00:00.000Z', approved_by: USER, approved_at: '2026-12-01T14:00:00.000Z', control_transfer_date: '2026-12-01', control_transfer_evidence_reference: 'DEMO-UI-S-1', control_transferred_by: USER, control_transferred_at: '2026-12-01T14:30:00.000Z', line_count: 1, total_quantity: 4, agreed_total_minor_units: '4400000', recognition_id: 'lr1', recognition_date: '2026-12-01', revenue_journal_batch_id: 'jb6', recognized_revenue_minor_units: '4400000', collected_minor_units: '4400000', outstanding_receivable_minor_units: '0' },
    { sale_id: 'ls2', organization_id: ORG, project_id: LS, buyer_party_id: 'p2', buyer_name: 'م. أحمد عبد الرحمن', sale_reference: 'DEMO-UI-SALE-2', agreement_reference: null, sale_date: '2026-11-15', currency: 'EGP', terms: null, evidence_reference: 'DEMO-UI-S-2', state: 'RECOGNIZED', control_state: 'CONTROL_TRANSFERRED', prepared_by: USER, prepared_at: '2026-11-15T09:00:00.000Z', approved_by: USER, approved_at: '2026-11-15T10:00:00.000Z', control_transfer_date: '2026-11-16', control_transfer_evidence_reference: 'DEMO-UI-S-2', control_transferred_by: USER, control_transferred_at: '2026-11-16T09:00:00.000Z', line_count: 1, total_quantity: 30, agreed_total_minor_units: '32000000', recognition_id: 'lr2', recognition_date: '2026-11-15', revenue_journal_batch_id: 'jb7', recognized_revenue_minor_units: '32000000', collected_minor_units: '28000000', outstanding_receivable_minor_units: '4000000' },
  ],
  livestock_sale_lines_read: [
    { sale_line_id: 'lsl1', organization_id: ORG, project_id: LS, sale_id: 'ls1', line_no: 1, cohort_id: COH1, cohort_reference: 'DEMO-UI-LS-B1', species: 'SHEEP', purpose: 'MEAT', quantity: 4, unit_price_minor_units: '1100000', line_amount_minor_units: '4400000', sale_out_event_id: 'lq3', sale_out_effective_at: '2026-12-01T12:00:00.000Z' },
    { sale_line_id: 'lsl2', organization_id: ORG, project_id: LS, sale_id: 'ls2', line_no: 1, cohort_id: COH2, cohort_reference: 'DEMO-UI-LS-B2', species: 'SHEEP', purpose: 'BREEDING', quantity: 30, unit_price_minor_units: '1066667', line_amount_minor_units: '32000000', sale_out_event_id: null, sale_out_effective_at: null },
  ],
  livestock_cohort_integrity_issues_read: [
    { organization_id: ORG, project_id: LS, cohort_id: COH2, code: 'OPEN_RECEIVABLE', severity: 'WARN', message_ar: 'الدفعة مغلقة وبها مبلغ غير محصَّل من المشتري.' },
  ],

  // -------------------------------------------------------------------------
  // Livestock (GF-020…GF-024). Two projects, two reporting currencies.
  //
  // Without these rows the farm dashboard rendered its empty state while the
  // read-model contract was never exercised in a browser — the same blind spot
  // the H1 fixtures above were added to close.
  // -------------------------------------------------------------------------
  livestock_sites_read: [
    { id: 'c1a00000-0000-4000-8000-000000000001', organization_id: ORG, project_id: LS, name: 'عنبر التسمين الرئيسي', internal_reference: 'DEMO-UI-SITE-01', site_type: 'BARN', location_description: 'طريق مصر إسكندرية الصحراوي', notes: null, created_by: USER, created_at: NOW },
  ],
  livestock_herds_read: [
    { id: 'c1a00000-0000-4000-8000-000000000011', organization_id: ORG, project_id: LS, name: 'قطيع التسمين أ', internal_reference: 'DEMO-UI-HERD-A', species: 'SHEEP', purpose: 'MEAT', breed_descriptor: 'غنم بلدي', created_by: USER, created_at: NOW },
    { id: 'c1a00000-0000-4000-8000-000000000012', organization_id: ORG, project_id: LS, name: 'قطيع التسمين ب', internal_reference: 'DEMO-UI-HERD-B', species: 'SHEEP', purpose: 'MEAT', breed_descriptor: null, created_by: USER, created_at: NOW },
    { id: 'c1a00000-0000-4000-8000-000000000013', organization_id: ORG, project_id: LS2, name: 'قطيع أغنام الخليج', internal_reference: 'DEMO-UI-HERD-G', species: 'SHEEP', purpose: 'MEAT', breed_descriptor: 'نجدي', created_by: USER, created_at: NOW },
  ],
  livestock_cohorts_read: [
    { id: 'c1a00000-0000-4000-8000-000000000021', organization_id: ORG, project_id: LS, herd_id: 'c1a00000-0000-4000-8000-000000000011', herd_name: 'قطيع التسمين أ', herd_reference: 'DEMO-UI-HERD-A', species: 'SHEEP', purpose: 'MEAT', initial_site_id: 'c1a00000-0000-4000-8000-000000000001', initial_site_name: 'عنبر التسمين الرئيسي', cohort_reference: 'LS-COH-01', origin_type: 'PURCHASED', origin_date: '2026-06-15', opening_headcount: 120, sex_composition: 'MALE', breed_descriptor: 'غنم بلدي', opening_weight_value: '30000', opening_weight_unit: 'KG', opening_weight_basis: 'COHORT_TOTAL', origin_evidence_reference: 'DEMO-UI-PUR-01', notes: null, created_by: USER, created_at: NOW, lifecycle_state: 'ACTIVE', operational_inception_at: '2026-06-15T09:00:00.000Z', is_operational_as_of_now: true },
    { id: 'c1a00000-0000-4000-8000-000000000022', organization_id: ORG, project_id: LS, herd_id: 'c1a00000-0000-4000-8000-000000000012', herd_name: 'قطيع التسمين ب', herd_reference: 'DEMO-UI-HERD-B', species: 'SHEEP', purpose: 'MEAT', initial_site_id: 'c1a00000-0000-4000-8000-000000000001', initial_site_name: 'عنبر التسمين الرئيسي', cohort_reference: 'LS-COH-02', origin_type: 'PURCHASED', origin_date: '2026-07-01', opening_headcount: 80, sex_composition: 'MIXED', breed_descriptor: null, opening_weight_value: null, opening_weight_unit: null, opening_weight_basis: null, origin_evidence_reference: null, notes: null, created_by: USER, created_at: NOW, lifecycle_state: 'ACTIVE', operational_inception_at: '2026-07-01T09:00:00.000Z', is_operational_as_of_now: true },
    { id: 'c1a00000-0000-4000-8000-000000000023', organization_id: ORG, project_id: LS, herd_id: 'c1a00000-0000-4000-8000-000000000011', herd_name: 'قطيع التسمين أ', herd_reference: 'DEMO-UI-HERD-A', species: 'SHEEP', purpose: 'MEAT', initial_site_id: 'c1a00000-0000-4000-8000-000000000001', initial_site_name: 'عنبر التسمين الرئيسي', cohort_reference: 'LS-COH-03', origin_type: 'PURCHASED', origin_date: '2026-05-01', opening_headcount: 40, sex_composition: 'MALE', breed_descriptor: null, opening_weight_value: null, opening_weight_unit: null, opening_weight_basis: null, origin_evidence_reference: null, notes: 'دورة مكتملة — بيعت بالكامل', created_by: USER, created_at: NOW, lifecycle_state: 'ACTIVE', operational_inception_at: '2026-05-01T09:00:00.000Z', is_operational_as_of_now: true },
    { id: 'c1a00000-0000-4000-8000-000000000024', organization_id: ORG, project_id: LS2, herd_id: 'c1a00000-0000-4000-8000-000000000013', herd_name: 'قطيع أغنام الخليج', herd_reference: 'DEMO-UI-HERD-G', species: 'SHEEP', purpose: 'MEAT', initial_site_id: null, initial_site_name: 'حظيرة الخليج', cohort_reference: 'GULF-COH-01', origin_type: 'PURCHASED', origin_date: '2026-07-10', opening_headcount: 200, sex_composition: 'MALE', breed_descriptor: 'نجدي', opening_weight_value: '7000', opening_weight_unit: 'KG', opening_weight_basis: 'COHORT_TOTAL', origin_evidence_reference: null, notes: null, created_by: USER, created_at: NOW, lifecycle_state: 'ACTIVE', operational_inception_at: '2026-07-10T09:00:00.000Z', is_operational_as_of_now: true },
  ],
  livestock_cohort_quantity_rollforward: [
    { cohort_id: 'c1a00000-0000-4000-8000-000000000021', organization_id: ORG, project_id: LS, cohort_reference: 'LS-COH-01', opening_headcount: 120, births: 0, mortality: 3, split_in: 0, split_out: 0, merge_in: 0, merge_out: 0, quantity_increase: 0, quantity_decrease: 3, current_quantity: 117 },
    { cohort_id: 'c1a00000-0000-4000-8000-000000000022', organization_id: ORG, project_id: LS, cohort_reference: 'LS-COH-02', opening_headcount: 80, births: 2, mortality: 1, split_in: 0, split_out: 0, merge_in: 0, merge_out: 0, quantity_increase: 12, quantity_decrease: 1, current_quantity: 91 },
    { cohort_id: 'c1a00000-0000-4000-8000-000000000023', organization_id: ORG, project_id: LS, cohort_reference: 'LS-COH-03', opening_headcount: 40, births: 0, mortality: 0, split_in: 0, split_out: 0, merge_in: 0, merge_out: 0, quantity_increase: 0, quantity_decrease: 40, current_quantity: 0 },
    { cohort_id: 'c1a00000-0000-4000-8000-000000000024', organization_id: ORG, project_id: LS2, cohort_reference: 'GULF-COH-01', opening_headcount: 200, births: 0, mortality: 4, split_in: 0, split_out: 0, merge_in: 0, merge_out: 0, quantity_increase: 0, quantity_decrease: 4, current_quantity: 196 },
  ],
  livestock_quantity_events_read: [
    { id: 'c1a00000-0000-4000-8000-000000000031', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000021', cohort_reference: 'LS-COH-01', event_type: 'MORTALITY', event_label: 'نفوق', direction: -1, quantity: 2, signed_quantity: -2, effective_at: '2026-08-12T07:00:00.000Z', is_effective_as_of_now: true, operation_id: null, cause_category: 'DISEASE', cause_detail: 'التهاب رئوي', disposal_method: 'BURIAL', evidence_reference: 'DEMO-UI-VET-01', notes: null, recorded_by: USER, recorded_at: '2026-08-12T09:00:00.000Z' },
    { id: 'c1a00000-0000-4000-8000-000000000032', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000021', cohort_reference: 'LS-COH-01', event_type: 'MORTALITY', event_label: 'نفوق', direction: -1, quantity: 1, signed_quantity: -1, effective_at: '2026-08-25T07:00:00.000Z', is_effective_as_of_now: true, operation_id: null, cause_category: 'WEATHER', cause_detail: null, disposal_method: 'BURIAL', evidence_reference: null, notes: null, recorded_by: USER, recorded_at: '2026-08-25T09:00:00.000Z' },
    { id: 'c1a00000-0000-4000-8000-000000000033', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000022', cohort_reference: 'LS-COH-02', event_type: 'BIRTH', event_label: 'ولادات', direction: 1, quantity: 2, signed_quantity: 2, effective_at: '2026-08-05T06:30:00.000Z', is_effective_as_of_now: true, operation_id: null, cause_category: null, cause_detail: null, disposal_method: null, evidence_reference: null, notes: null, recorded_by: USER, recorded_at: '2026-08-05T08:00:00.000Z' },
    { id: 'c1a00000-0000-4000-8000-000000000034', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000022', cohort_reference: 'LS-COH-02', event_type: 'PURCHASE_IN', event_label: 'شراء / إضافة خارجية', direction: 1, quantity: 10, signed_quantity: 10, effective_at: '2026-08-18T08:00:00.000Z', is_effective_as_of_now: true, operation_id: null, cause_category: null, cause_detail: null, disposal_method: null, evidence_reference: 'DEMO-UI-PUR-02', notes: null, recorded_by: USER, recorded_at: '2026-08-18T10:00:00.000Z' },
    { id: 'c1a00000-0000-4000-8000-000000000035', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000022', cohort_reference: 'LS-COH-02', event_type: 'MORTALITY', event_label: 'نفوق', direction: -1, quantity: 1, signed_quantity: -1, effective_at: '2026-08-27T07:00:00.000Z', is_effective_as_of_now: true, operation_id: null, cause_category: 'INJURY', cause_detail: null, disposal_method: 'BURIAL', evidence_reference: null, notes: null, recorded_by: USER, recorded_at: '2026-08-27T09:00:00.000Z' },
    { id: 'c1a00000-0000-4000-8000-000000000036', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000023', cohort_reference: 'LS-COH-03', event_type: 'SALE_OUT', event_label: 'صادر بيع', direction: -1, quantity: 40, signed_quantity: -40, effective_at: '2026-08-30T09:00:00.000Z', is_effective_as_of_now: true, operation_id: null, cause_category: null, cause_detail: null, disposal_method: null, evidence_reference: 'DEMO-UI-SALE-01', notes: null, recorded_by: USER, recorded_at: '2026-08-30T11:00:00.000Z' },
    { id: 'c1a00000-0000-4000-8000-000000000037', organization_id: ORG, project_id: LS2, cohort_id: 'c1a00000-0000-4000-8000-000000000024', cohort_reference: 'GULF-COH-01', event_type: 'MORTALITY', event_label: 'نفوق', direction: -1, quantity: 4, signed_quantity: -4, effective_at: '2026-08-22T06:00:00.000Z', is_effective_as_of_now: true, operation_id: null, cause_category: 'WEATHER', cause_detail: 'إجهاد حراري', disposal_method: 'BURIAL', evidence_reference: null, notes: null, recorded_by: USER, recorded_at: '2026-08-22T08:00:00.000Z' },
  ],
  livestock_weight_events_read: [
    { id: 'c1a00000-0000-4000-8000-000000000041', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000021', cohort_reference: 'LS-COH-01', effective_at: '2026-07-01T08:00:00.000Z', method: 'COHORT_TOTAL', weight_value: '4320', weight_unit: 'KG', value_meaning: 'COHORT_TOTAL_MEASURED', is_estimate: false, measured_animal_count: 120, sample_size: null, confidence_level: 'HIGH', evidence_reference: 'DEMO-UI-W-01', notes: null, recorded_by: USER, recorded_at: '2026-07-01T09:00:00.000Z' },
    { id: 'c1a00000-0000-4000-8000-000000000042', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000021', cohort_reference: 'LS-COH-01', effective_at: '2026-08-20T08:00:00.000Z', method: 'COHORT_TOTAL', weight_value: '5382', weight_unit: 'KG', value_meaning: 'COHORT_TOTAL_MEASURED', is_estimate: false, measured_animal_count: 117, sample_size: null, confidence_level: 'HIGH', evidence_reference: 'DEMO-UI-W-02', notes: null, recorded_by: USER, recorded_at: '2026-08-20T09:00:00.000Z' },
    { id: 'c1a00000-0000-4000-8000-000000000043', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000022', cohort_reference: 'LS-COH-02', effective_at: '2026-08-10T08:00:00.000Z', method: 'SAMPLED_AVERAGE', weight_value: '44', weight_unit: 'KG', value_meaning: 'AVERAGE_PER_ANIMAL_SAMPLED', is_estimate: false, measured_animal_count: null, sample_size: 15, confidence_level: 'MEDIUM', evidence_reference: 'DEMO-UI-W-03', notes: null, recorded_by: USER, recorded_at: '2026-08-10T09:00:00.000Z' },
    { id: 'c1a00000-0000-4000-8000-000000000044', organization_id: ORG, project_id: LS2, cohort_id: 'c1a00000-0000-4000-8000-000000000024', cohort_reference: 'GULF-COH-01', effective_at: '2026-08-28T08:00:00.000Z', method: 'COHORT_TOTAL', weight_value: '8400', weight_unit: 'KG', value_meaning: 'COHORT_TOTAL_MEASURED', is_estimate: false, measured_animal_count: 196, sample_size: null, confidence_level: 'HIGH', evidence_reference: null, notes: null, recorded_by: USER, recorded_at: '2026-08-28T09:00:00.000Z' },
  ],
  livestock_cohort_movements_read: [
    { id: 'c1a00000-0000-4000-8000-000000000051', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000022', cohort_reference: 'LS-COH-02', previous_movement_id: null, effective_at: '2026-08-14T07:00:00.000Z', source_site_id: 'c1a00000-0000-4000-8000-000000000001', source_site_name: 'عنبر التسمين الرئيسي', source_herd_id: 'c1a00000-0000-4000-8000-000000000012', source_herd_name: 'قطيع التسمين ب', destination_site_id: 'c1a00000-0000-4000-8000-000000000001', destination_site_name: 'حظيرة التسمين ٢', destination_herd_id: 'c1a00000-0000-4000-8000-000000000012', destination_herd_name: 'قطيع التسمين ب', site_changed: true, herd_changed: false, reason: 'توسعة الحظيرة', evidence_reference: null, notes: null, moved_by: USER, recorded_at: '2026-08-14T09:00:00.000Z' },
  ],
  livestock_feed_issues_read: [
    { id: 'c1a00000-0000-4000-8000-000000000061', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000021', cohort_reference: 'LS-COH-01', feed_item_id: 'fi-1', item_reference: 'DEMO-UI-FEED-1', feed_item_name: 'علف مركز تسمين', feed_category: 'CONCENTRATE', quantity: '3400.500', unit: 'KG', effective_at: '2026-08-02T06:00:00.000Z', feeding_period_start: '2026-08-01', feeding_period_end: '2026-08-07', issued_by_name: 'مشرف المزرعة', evidence_reference: 'DEMO-UI-FEED-EV-1', notes: null, recorded_at: '2026-08-02T08:00:00.000Z' },
    { id: 'c1a00000-0000-4000-8000-000000000062', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000021', cohort_reference: 'LS-COH-01', feed_item_id: 'fi-2', item_reference: 'DEMO-UI-FEED-2', feed_item_name: 'علف خشن — برسيم', feed_category: 'ROUGHAGE', quantity: '3600', unit: 'KG', effective_at: '2026-08-21T06:00:00.000Z', feeding_period_start: '2026-08-20', feeding_period_end: '2026-08-26', issued_by_name: 'مشرف المزرعة', evidence_reference: 'DEMO-UI-FEED-EV-2', notes: null, recorded_at: '2026-08-21T08:00:00.000Z' },
    { id: 'c1a00000-0000-4000-8000-000000000063', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000022', cohort_reference: 'LS-COH-02', feed_item_id: 'fi-3', item_reference: 'DEMO-UI-FEED-3', feed_item_name: 'مكمل معدني', feed_category: 'MINERAL', quantity: '95.250', unit: 'KG', effective_at: '2026-08-09T06:00:00.000Z', feeding_period_start: '2026-08-08', feeding_period_end: '2026-08-14', issued_by_name: 'مشرف المزرعة', evidence_reference: 'DEMO-UI-FEED-EV-3', notes: null, recorded_at: '2026-08-09T08:00:00.000Z' },
    { id: 'c1a00000-0000-4000-8000-000000000064', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000022', cohort_reference: 'LS-COH-02', feed_item_id: 'fi-4', item_reference: 'DEMO-UI-FEED-4', feed_item_name: 'شرش لبني', feed_category: 'SUPPLEMENT', quantity: '80.750', unit: 'LITER', effective_at: '2026-08-15T06:00:00.000Z', feeding_period_start: '2026-08-14', feeding_period_end: '2026-08-20', issued_by_name: 'مشرف المزرعة', evidence_reference: null, notes: null, recorded_at: '2026-08-15T08:00:00.000Z' },
    { id: 'c1a00000-0000-4000-8000-000000000065', organization_id: ORG, project_id: LS2, cohort_id: 'c1a00000-0000-4000-8000-000000000024', cohort_reference: 'GULF-COH-01', feed_item_id: 'fi-5', item_reference: 'DEMO-UI-FEED-5', feed_item_name: 'شعير مجروش', feed_category: 'CONCENTRATE', quantity: '1250', unit: 'KG', effective_at: '2026-08-24T06:00:00.000Z', feeding_period_start: '2026-08-23', feeding_period_end: '2026-08-29', issued_by_name: 'مشرف الحظيرة', evidence_reference: 'DEMO-UI-FEED-EV-5', notes: null, recorded_at: '2026-08-24T08:00:00.000Z' },
  ],
  livestock_feed_conversion_metrics: [
    { cohort_id: 'c1a00000-0000-4000-8000-000000000021', organization_id: ORG, project_id: LS, cohort_reference: 'LS-COH-01', previous_weight_event_id: 'c1a00000-0000-4000-8000-000000000041', previous_weight_at: '2026-07-01T08:00:00.000Z', latest_weight_event_id: 'c1a00000-0000-4000-8000-000000000042', latest_weight_at: '2026-08-20T08:00:00.000Z', feed_quantity_kg: '7000', weight_gain_kg: '1062', fcr: '6.59', metric_status: 'AVAILABLE' },
    { cohort_id: 'c1a00000-0000-4000-8000-000000000022', organization_id: ORG, project_id: LS, cohort_reference: 'LS-COH-02', previous_weight_event_id: null, previous_weight_at: null, latest_weight_event_id: 'c1a00000-0000-4000-8000-000000000043', latest_weight_at: '2026-08-10T08:00:00.000Z', feed_quantity_kg: null, weight_gain_kg: null, fcr: null, metric_status: 'INCOMPARABLE_WEIGHT_BASIS' },
    { cohort_id: 'c1a00000-0000-4000-8000-000000000024', organization_id: ORG, project_id: LS2, cohort_reference: 'GULF-COH-01', previous_weight_event_id: null, previous_weight_at: null, latest_weight_event_id: 'c1a00000-0000-4000-8000-000000000044', latest_weight_at: '2026-08-28T08:00:00.000Z', feed_quantity_kg: null, weight_gain_kg: null, fcr: null, metric_status: 'INSUFFICIENT_WEIGHT_EVENTS' },
  ],
  livestock_cohort_cost_attributions_read: [
    { id: 'c1a00000-0000-4000-8000-000000000071', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000021', source_journal_line_id: 'jl-1', source_journal_batch_id: 'jb-1', obligation_id: 'ob-1', source_description: 'توريد علف مركز', source_transaction_date: '2026-08-03', attributed_amount_minor_units: '7000000', currency: 'EGP', cost_category: 'FEED', policy_reference: 'POL-COST-01', evidence_reference: 'DEMO-UI-COST-EV-1', reversal_of_attribution_id: null, is_active: true, recorded_by: USER, recorded_at: '2026-08-03T10:00:00.000Z', authoritative_source: 'journal' },
    { id: 'c1a00000-0000-4000-8000-000000000072', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000021', source_journal_line_id: 'jl-2', source_journal_batch_id: 'jb-2', obligation_id: null, source_description: 'أجور عمال الحظيرة', source_transaction_date: '2026-08-20', attributed_amount_minor_units: '1800000', currency: 'EGP', cost_category: 'LABOR', policy_reference: 'POL-COST-01', evidence_reference: 'DEMO-UI-COST-EV-2', reversal_of_attribution_id: null, is_active: true, recorded_by: USER, recorded_at: '2026-08-20T10:00:00.000Z', authoritative_source: 'journal' },
    { id: 'c1a00000-0000-4000-8000-000000000073', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000022', source_journal_line_id: 'jl-3', source_journal_batch_id: 'jb-3', obligation_id: 'ob-3', source_description: 'مكمل مستورد — فاتورة دولارية', source_transaction_date: '2026-08-19', attributed_amount_minor_units: '60000', currency: 'USD', cost_category: 'FEED', policy_reference: 'POL-COST-01', evidence_reference: 'DEMO-UI-COST-EV-3', reversal_of_attribution_id: null, is_active: true, recorded_by: USER, recorded_at: '2026-08-19T10:00:00.000Z', authoritative_source: 'journal' },
    { id: 'c1a00000-0000-4000-8000-000000000077', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000022', source_journal_line_id: 'jl-7', source_journal_batch_id: 'jb-7', obligation_id: null, source_description: 'علف مكمل محلي', source_transaction_date: '2026-08-12', attributed_amount_minor_units: '400000', currency: 'EGP', cost_category: 'FEED', policy_reference: 'POL-COST-01', evidence_reference: null, reversal_of_attribution_id: null, is_active: true, recorded_by: USER, recorded_at: '2026-08-12T10:00:00.000Z', authoritative_source: 'journal' },
    { id: 'c1a00000-0000-4000-8000-000000000074', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000022', source_journal_line_id: 'jl-4', source_journal_batch_id: 'jb-4', obligation_id: null, source_description: 'شراء 10 رؤوس إضافة', source_transaction_date: '2026-08-18', attributed_amount_minor_units: '900000', currency: 'EGP', cost_category: 'ACQUISITION', policy_reference: 'POL-COST-01', evidence_reference: null, reversal_of_attribution_id: null, is_active: true, recorded_by: USER, recorded_at: '2026-08-18T10:00:00.000Z', authoritative_source: 'journal' },
    { id: 'c1a00000-0000-4000-8000-000000000075', organization_id: ORG, project_id: LS, cohort_id: 'c1a00000-0000-4000-8000-000000000023', source_journal_line_id: 'jl-5', source_journal_batch_id: 'jb-5', obligation_id: null, source_description: 'نقل للبيع', source_transaction_date: '2026-08-29', attributed_amount_minor_units: '300000', currency: 'EGP', cost_category: 'TRANSPORT', policy_reference: 'POL-COST-01', evidence_reference: null, reversal_of_attribution_id: null, is_active: true, recorded_by: USER, recorded_at: '2026-08-29T10:00:00.000Z', authoritative_source: 'journal' },
    { id: 'c1a00000-0000-4000-8000-000000000076', organization_id: ORG, project_id: LS2, cohort_id: 'c1a00000-0000-4000-8000-000000000024', source_journal_line_id: 'jl-6', source_journal_batch_id: 'jb-6', obligation_id: null, source_description: 'علف شعير', source_transaction_date: '2026-08-25', attributed_amount_minor_units: '480000', currency: 'OMR', cost_category: 'FEED', policy_reference: 'POL-COST-01', evidence_reference: null, reversal_of_attribution_id: null, is_active: true, recorded_by: USER, recorded_at: '2026-08-25T10:00:00.000Z', authoritative_source: 'journal' },
  ],
  livestock_cohort_results_read: [
    { cohort_id: 'c1a00000-0000-4000-8000-000000000021', organization_id: ORG, project_id: LS, cohort_reference: 'LS-COH-01', herd_name: 'قطيع التسمين أ', species: 'SHEEP', purpose: 'MEAT', lifecycle_state: 'ACTIVE', opening_headcount: 120, births: 0, purchase_in: 0, split_in: 0, merge_in: 0, mortality: 3, sale_out: 0, split_out: 0, merge_out: 0, unsold_live_quantity: 117, sale_count: 0, recognized_revenue_minor_units: '0', cash_collected_minor_units: '0', receivable_outstanding_minor_units: '0', attributed_operating_cost_minor_units: '8800000', acquisition_attributed_cost_minor_units: '0', operating_result_to_date_minor_units: '-8800000', currency: 'EGP', realized_average_selling_price_minor_units: null, unsold_live_quantity_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY', biological_asset_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY', cogs_status: 'NOT_GUESSED', closed_by: null, closed_at: null, close_reason: null },
    { cohort_id: 'c1a00000-0000-4000-8000-000000000022', organization_id: ORG, project_id: LS, cohort_reference: 'LS-COH-02', herd_name: 'قطيع التسمين ب', species: 'SHEEP', purpose: 'MEAT', lifecycle_state: 'ACTIVE', opening_headcount: 80, births: 2, purchase_in: 10, split_in: 0, merge_in: 0, mortality: 1, sale_out: 0, split_out: 0, merge_out: 0, unsold_live_quantity: 91, sale_count: 0, recognized_revenue_minor_units: '0', cash_collected_minor_units: '0', receivable_outstanding_minor_units: '0', attributed_operating_cost_minor_units: '400000', acquisition_attributed_cost_minor_units: '900000', operating_result_to_date_minor_units: '-400000', currency: 'EGP', realized_average_selling_price_minor_units: null, unsold_live_quantity_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY', biological_asset_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY', cogs_status: 'NOT_GUESSED', closed_by: null, closed_at: null, close_reason: null },
    { cohort_id: 'c1a00000-0000-4000-8000-000000000023', organization_id: ORG, project_id: LS, cohort_reference: 'LS-COH-03', herd_name: 'قطيع التسمين أ', species: 'SHEEP', purpose: 'MEAT', lifecycle_state: 'ACTIVE', opening_headcount: 40, births: 0, purchase_in: 0, split_in: 0, merge_in: 0, mortality: 0, sale_out: 40, split_out: 0, merge_out: 0, unsold_live_quantity: 0, sale_count: 1, recognized_revenue_minor_units: '42000000', cash_collected_minor_units: '35000000', receivable_outstanding_minor_units: '7000000', attributed_operating_cost_minor_units: '300000', acquisition_attributed_cost_minor_units: '26600000', operating_result_to_date_minor_units: '41700000', currency: 'EGP', realized_average_selling_price_minor_units: '1050000', unsold_live_quantity_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY', biological_asset_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY', cogs_status: 'NOT_GUESSED', closed_by: null, closed_at: null, close_reason: null },
    { cohort_id: 'c1a00000-0000-4000-8000-000000000024', organization_id: ORG, project_id: LS2, cohort_reference: 'GULF-COH-01', herd_name: 'قطيع أغنام الخليج', species: 'SHEEP', purpose: 'MEAT', lifecycle_state: 'ACTIVE', opening_headcount: 200, births: 0, purchase_in: 0, split_in: 0, merge_in: 0, mortality: 4, sale_out: 0, split_out: 0, merge_out: 0, unsold_live_quantity: 196, sale_count: 0, recognized_revenue_minor_units: '0', cash_collected_minor_units: '0', receivable_outstanding_minor_units: '0', attributed_operating_cost_minor_units: '480000', acquisition_attributed_cost_minor_units: '0', operating_result_to_date_minor_units: '-480000', currency: 'OMR', realized_average_selling_price_minor_units: null, unsold_live_quantity_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY', biological_asset_value_status: 'UNAVAILABLE_NOT_RECOGNIZED_BY_CURRENT_POLICY', cogs_status: 'NOT_GUESSED', closed_by: null, closed_at: null, close_reason: null },
  ],
  livestock_cohort_mortality_rate_read: [
    { cohort_id: 'c1a00000-0000-4000-8000-000000000021', organization_id: ORG, project_id: LS, cohort_reference: 'LS-COH-01', opening_headcount: 120, births: 0, split_in: 0, merge_in: 0, mortality_quantity: 3, quantity_basis: 120, rate_status: 'OK' },
    { cohort_id: 'c1a00000-0000-4000-8000-000000000022', organization_id: ORG, project_id: LS, cohort_reference: 'LS-COH-02', opening_headcount: 80, births: 2, split_in: 0, merge_in: 10, mortality_quantity: 1, quantity_basis: 92, rate_status: 'OK' },
    { cohort_id: 'c1a00000-0000-4000-8000-000000000023', organization_id: ORG, project_id: LS, cohort_reference: 'LS-COH-03', opening_headcount: 40, births: 0, split_in: 0, merge_in: 0, mortality_quantity: 0, quantity_basis: 40, rate_status: 'OK' },
    { cohort_id: 'c1a00000-0000-4000-8000-000000000024', organization_id: ORG, project_id: LS2, cohort_reference: 'GULF-COH-01', opening_headcount: 200, births: 0, split_in: 0, merge_in: 0, mortality_quantity: 4, quantity_basis: 200, rate_status: 'OK' },
  ],
  livestock_sales_read: [
    { sale_id: 'c1a00000-0000-4000-8000-000000000081', organization_id: ORG, project_id: LS, buyer_party_id: 'p1', buyer_name: 'شركة البناء الحديث', sale_reference: 'DEMO-UI-SALE-01', agreement_reference: null, sale_date: '2026-08-30', currency: 'EGP', terms: null, evidence_reference: 'DEMO-UI-SALE-EV', state: 'RECOGNIZED', control_state: 'SETTLED', prepared_by: USER, prepared_at: '2026-08-30T09:00:00.000Z', approved_by: USER, approved_at: '2026-08-30T09:30:00.000Z', control_transfer_date: '2026-08-30', control_transfer_evidence_reference: null, control_transferred_by: USER, control_transferred_at: '2026-08-30T10:00:00.000Z', line_count: 1, total_quantity: 40, agreed_total_minor_units: '42000000', recognition_id: 'rec-1', recognition_date: '2026-08-30', revenue_journal_batch_id: 'jb-sale-1', recognized_revenue_minor_units: '42000000', collected_minor_units: '35000000', outstanding_receivable_minor_units: '7000000' },
  ],
};

const empty = {
  organizations: populated.organizations,
  memberships: populated.memberships,
};

export const fixtures = { populated, empty };

// Search and filter read models (animals + bookings), synthetic like the rest.
fixtures.populated["livestock_animal_search_read"] = [{"animal_id": "66666666-6666-4666-8666-666666666601", "organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "cohort_id": "55555555-5555-4555-8555-555555555551", "cohort_reference": "SH-2026", "species": "SHEEP", "owner_number": "K-101", "identifier_normalized": "K101", "sex": "MALE", "entry_date": "2026-10-02", "entry_weight_kg": "27.500", "status": "ACTIVE", "exit_on": null, "slaughter_event_id": null, "withdrawal_ends_at": null, "under_treatment": false}, {"animal_id": "66666666-6666-4666-8666-666666666602", "organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "cohort_id": "55555555-5555-4555-8555-555555555551", "cohort_reference": "SH-2026", "species": "SHEEP", "owner_number": "K-102", "identifier_normalized": "K102", "sex": "FEMALE", "entry_date": "2026-10-02", "entry_weight_kg": "27.500", "status": "ACTIVE", "exit_on": null, "slaughter_event_id": null, "withdrawal_ends_at": "2026-12-12T00:00:00Z", "under_treatment": true}, {"animal_id": "66666666-6666-4666-8666-666666666603", "organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "cohort_id": "55555555-5555-4555-8555-555555555551", "cohort_reference": "SH-2026", "species": "SHEEP", "owner_number": "K-103", "identifier_normalized": "K103", "sex": "MALE", "entry_date": "2026-10-02", "entry_weight_kg": "27.500", "status": "SLAUGHTERED", "exit_on": null, "slaughter_event_id": null, "withdrawal_ends_at": null, "under_treatment": false}, {"animal_id": "66666666-6666-4666-8666-666666666604", "organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "cohort_id": "55555555-5555-4555-8555-555555555551", "cohort_reference": "SH-2026", "species": "SHEEP", "owner_number": "K-104", "identifier_normalized": "K104", "sex": "FEMALE", "entry_date": "2026-10-02", "entry_weight_kg": "27.500", "status": "ACTIVE", "exit_on": null, "slaughter_event_id": null, "withdrawal_ends_at": null, "under_treatment": false}, {"animal_id": "66666666-6666-4666-8666-666666666605", "organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "cohort_id": "55555555-5555-4555-8555-555555555551", "cohort_reference": "SH-2026", "species": "SHEEP", "owner_number": "K-105", "identifier_normalized": "K105", "sex": "MALE", "entry_date": "2026-10-02", "entry_weight_kg": "27.500", "status": "SOLD", "exit_on": null, "slaughter_event_id": null, "withdrawal_ends_at": null, "under_treatment": false}, {"animal_id": "66666666-6666-4666-8666-666666666606", "organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "cohort_id": "55555555-5555-4555-8555-555555555551", "cohort_reference": "SH-2026", "species": "SHEEP", "owner_number": "K-106", "identifier_normalized": "K106", "sex": "FEMALE", "entry_date": "2026-10-02", "entry_weight_kg": "27.500", "status": "ACTIVE", "exit_on": null, "slaughter_event_id": null, "withdrawal_ends_at": null, "under_treatment": false}];
fixtures.populated["livestock_animal_summary_read"] = [{"organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "total_count": 6, "active_count": 4, "slaughtered_count": 1, "sold_count": 1, "dead_count": 0}];
fixtures.populated["livestock_under_treatment_read"] = [{"organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "animal_id": "66666666-6666-4666-8666-666666666602", "withdrawal_ends_at": "2026-12-12T00:00:00Z"}];
fixtures.populated["livestock_booking_search_read"] = [{"id": "77777777-7777-4777-8777-777777777701", "organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "customer_name": "أحمد مصطفى", "customer_phone": "0101 234 5678", "customer_address": "سيدي جابر، الإسكندرية", "customer_phone_search": "1012345678", "customer_search_key": "أحمد مصطفى", "wanted_on": null, "portion": "QUARTER", "booked_on": "2026-12-05", "pricing_basis": "PER_PORTION", "price_minor_units": "150000", "deposit_minor_units": "20000", "currency": "EGP", "status": "OPEN", "slaughter_event_id": null, "target_weight_kg": null, "remaining_weight_kg": "0", "allocated_events": 0, "allocated_weight_kg": null, "allocated_at": null, "delivered_on": null, "delivered_weight_kg": null, "total_minor_units": null, "remaining_minor_units": null, "canceled_on": null, "cancel_reason": null, "deposit_disposition": null, "deposit_disposition_note": null, "notes": null, "created_at": "2026-12-05T09:00:00Z", "is_late": false, "booked_today": true}, {"id": "77777777-7777-4777-8777-777777777702", "organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "customer_name": "منى عبد الله", "customer_phone": "+20 100 111 2222", "customer_address": null, "customer_phone_search": "1001112222", "customer_search_key": "منى عبد الله", "wanted_on": "2026-12-03", "portion": "QUARTER", "booked_on": "2026-11-24", "pricing_basis": "PER_PORTION", "price_minor_units": "150000", "deposit_minor_units": "20000", "currency": "EGP", "status": "ALLOCATED", "slaughter_event_id": "88888888-8888-4888-8888-888888888801", "target_weight_kg": "7.500", "remaining_weight_kg": "0", "allocated_events": 0, "allocated_weight_kg": "7.500", "allocated_at": "2026-12-01T10:00:00Z", "delivered_on": null, "delivered_weight_kg": null, "total_minor_units": null, "remaining_minor_units": null, "canceled_on": null, "cancel_reason": null, "deposit_disposition": null, "deposit_disposition_note": null, "notes": null, "created_at": "2026-12-05T09:00:00Z", "is_late": true, "booked_today": false}, {"id": "77777777-7777-4777-8777-777777777703", "organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "customer_name": "سعيد حسن", "customer_phone": null, "customer_address": null, "customer_phone_search": null, "customer_search_key": "سعيد حسن", "portion": "QUARTER", "booked_on": "2026-11-27", "pricing_basis": "PER_PORTION", "price_minor_units": "150000", "deposit_minor_units": "20000", "currency": "EGP", "status": "PARTIAL", "slaughter_event_id": null, "target_weight_kg": "15.000", "remaining_weight_kg": "6.000", "allocated_events": 1, "allocated_weight_kg": "9.000", "allocated_at": null, "delivered_on": null, "delivered_weight_kg": null, "total_minor_units": null, "remaining_minor_units": null, "canceled_on": null, "cancel_reason": null, "deposit_disposition": null, "deposit_disposition_note": null, "notes": null, "created_at": "2026-12-05T09:00:00Z", "is_late": true, "booked_today": false}, {"id": "77777777-7777-4777-8777-777777777704", "organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "customer_name": "هدى فتحي", "customer_phone": null, "customer_address": null, "customer_phone_search": null, "customer_search_key": "هدى فتحي", "portion": "QUARTER", "booked_on": "2026-11-20", "pricing_basis": "PER_PORTION", "price_minor_units": "150000", "deposit_minor_units": "20000", "currency": "EGP", "status": "DELIVERED", "slaughter_event_id": null, "target_weight_kg": null, "remaining_weight_kg": "0", "allocated_events": 0, "allocated_weight_kg": null, "allocated_at": null, "delivered_on": "2026-11-28", "delivered_weight_kg": "7.200", "total_minor_units": "150000", "remaining_minor_units": "130000", "canceled_on": null, "cancel_reason": null, "deposit_disposition": null, "deposit_disposition_note": null, "notes": null, "created_at": "2026-12-05T09:00:00Z", "is_late": false, "booked_today": false}, {"id": "77777777-7777-4777-8777-777777777705", "organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "customer_name": "كريم سمير", "customer_phone": null, "customer_address": null, "customer_phone_search": null, "customer_search_key": "كريم سمير", "portion": "QUARTER", "booked_on": "2026-11-18", "pricing_basis": "PER_PORTION", "price_minor_units": "150000", "deposit_minor_units": "20000", "currency": "EGP", "status": "CANCELED", "slaughter_event_id": null, "target_weight_kg": null, "remaining_weight_kg": "0", "allocated_events": 0, "allocated_weight_kg": null, "allocated_at": null, "delivered_on": null, "delivered_weight_kg": null, "total_minor_units": null, "remaining_minor_units": null, "canceled_on": "2026-11-22", "cancel_reason": "غيّر رأيه", "deposit_disposition": "KEPT_BY_FARM", "deposit_disposition_note": null, "notes": null, "created_at": "2026-12-05T09:00:00Z", "is_late": false, "booked_today": false}];
fixtures.populated["livestock_booking_summary_read"] = [{"organization_id": "33333333-3333-4333-8333-333333333331", "project_id": "33333333-3333-4333-8333-333333333333", "total_count": 5, "today_count": 1, "waiting_count": 1, "partial_count": 1, "ready_count": 1, "delivered_count": 1, "canceled_count": 1, "late_count": 2, "needed_weight_kg": "6.000"}];
