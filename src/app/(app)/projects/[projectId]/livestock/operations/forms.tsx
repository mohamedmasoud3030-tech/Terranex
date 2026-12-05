'use client';

import { useActionState, useState } from 'react';
import type { ActionState } from '@/features/auth/actions';
import { useCommandIdempotencyKey } from '@/features/livestock/use-command-idempotency-key';
import {
  createFeedItem,
  createMedicineProduct,
  closeHealthDue,
  identifyAnimal,
  recordFeedIssue,
  recordHealthEvent,
  recordReproductionEvent,
  scheduleHealthDue,
} from '@/features/livestock/operations-actions';
import {
  ADMINISTRATION_ROUTES,
  ANIMAL_IDENTIFIER_TYPES,
  ANIMAL_SEXES,
  BIRTH_QUANTITY_EFFECTS,
  CONDITION_CLASSIFICATIONS,
  DOSE_UNITS,
  FEED_CATEGORIES,
  FEED_UNITS,
  HEALTH_DUE_CLOSURE_KINDS,
  HEALTH_DUE_KINDS,
  HEALTH_EVENT_TYPES,
  MEDICINE_PRODUCT_KINDS,
  PREGNANCY_STATUSES,
  REPRODUCTION_EVENT_TYPES,
  SERVICE_METHODS,
} from '@/features/livestock/operations-schema';
import {
  ADMINISTRATION_ROUTE_LABEL,
  ANIMAL_IDENTIFIER_TYPE_LABEL,
  ANIMAL_SEX_LABEL,
  BIRTH_QUANTITY_EFFECT_LABEL,
  CONDITION_LABEL,
  DOSE_UNIT_LABEL,
  FEED_CATEGORY_LABEL,
  FEED_UNIT_LABEL,
  HEALTH_DUE_CLOSURE_LABEL,
  HEALTH_DUE_KIND_LABEL,
  HEALTH_EVENT_LABEL,
  MEDICINE_PRODUCT_KIND_LABEL,
  PREGNANCY_STATUS_LABEL,
  REPRODUCTION_EVENT_LABEL,
  SERVICE_METHOD_LABEL,
} from '@/features/livestock/operations-labels';
import type {
  AnimalRead,
  FeedItemRead,
  HealthDueItemRead,
  HealthEventRead,
  MedicineProductRead,
} from '@/features/livestock/operations-queries';
import { formatMinorUnits } from '@/shared/money';
import type { CohortRead, HerdRead, LivestockCostSourceRead, SiteRead } from '@/features/livestock/queries';

const initialState: ActionState = {};
type Context = Readonly<{ organizationId: string; projectId: string; commandNonce: string }>;

function CommandFields({ organizationId, projectId, idempotencyKey }: Readonly<{
  organizationId: string; projectId: string; idempotencyKey: string;
}>) {
  return <>
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="projectId" value={projectId} />
    <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
  </>;
}

function SubmitResult({ state, pending, label }: Readonly<{
  state: ActionState; pending: boolean; label: string;
}>) {
  return <div className="full stack">
    {state.error ? <p className="error" role="alert">{state.error}</p> : null}
    {!state.error && (state.successCount ?? 0) > 0
      ? <output className="status">تم الحفظ بنجاح كحقيقة تشغيلية ثابتة.</output>
      : null}
    <button type="submit" disabled={pending}>{pending ? 'جارٍ الحفظ…' : label}</button>
  </div>;
}

function CohortSelect({ cohorts, name = 'cohortId' }: Readonly<{
  cohorts: readonly CohortRead[]; name?: string;
}>) {
  return <select name={name} required>
    {cohorts.map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.cohort_reference}</option>)}
  </select>;
}

export function MedicineProductForm({ commandNonce, ...context }: Context) {
  const [state, action, pending] = useActionState(createMedicineProduct, initialState);
  const key = useCommandIdempotencyKey('ls23-product', state, commandNonce);
  return <form action={action} className="form-grid">
    <CommandFields {...context} idempotencyKey={key} />
    <label><span>مرجع المنتج</span><input name="productReference" required maxLength={80} /></label>
    <label><span>اسم المنتج</span><input name="name" required minLength={2} maxLength={160} /></label>
    <label><span>النوع</span><select name="productKind">{MEDICINE_PRODUCT_KINDS.map((v) => <option key={v} value={v}>{MEDICINE_PRODUCT_KIND_LABEL[v]}</option>)}</select></label>
    <label><span>المادة الفعالة <span className="muted">(اختياري)</span></span><input name="activeIngredient" maxLength={200} /></label>
    <label><span>فترة السحب الافتراضية بالأيام</span><input name="defaultWithdrawalDays" inputMode="numeric" pattern="[0-9]+" defaultValue="0" required /></label>
    <label className="full"><span>ملاحظات <span className="muted">(اختياري)</span></span><textarea name="notes" maxLength={2000} /></label>
    <p className="muted full">هذا مرجع تشغيلي ثابت، وليس رصيد صيدلية أو مخزون دواء. صفر يعني صراحةً عدم وجود فترة سحب.</p>
    <SubmitResult state={state} pending={pending} label="إضافة مرجع المنتج" />
  </form>;
}

export function AnimalForm({ cohorts, commandNonce, ...context }: Context & Readonly<{
  cohorts: readonly CohortRead[];
}>) {
  const [state, action, pending] = useActionState(identifyAnimal, initialState);
  const key = useCommandIdempotencyKey('ls23-animal', state, commandNonce);
  if (cohorts.length === 0) return <p className="muted">لا توجد دفعة نشطة برصيد موجب لتعريف حيوان داخلها.</p>;
  return <form action={action} className="form-grid">
    <CommandFields {...context} idempotencyKey={key} />
    <label><span>الدفعة</span><CohortSelect cohorts={cohorts} /></label>
    <label><span>نوع المعرّف</span><select name="identifierType">{ANIMAL_IDENTIFIER_TYPES.map((v) => <option key={v} value={v}>{ANIMAL_IDENTIFIER_TYPE_LABEL[v]}</option>)}</select></label>
    <label><span>قيمة المعرّف</span><input name="identifierValue" required maxLength={100} /></label>
    <label><span>الجنس</span><select name="sex">{ANIMAL_SEXES.map((v) => <option key={v} value={v}>{ANIMAL_SEX_LABEL[v]}</option>)}</select></label>
    <label><span>تاريخ الميلاد <span className="muted">(اختياري)</span></span><input name="birthDate" type="date" /></label>
    <label><span>السلالة <span className="muted">(اختياري)</span></span><input name="breedDescriptor" maxLength={120} /></label>
    <label><span>وقت التعريف</span><input name="identifiedAt" type="datetime-local" required /></label>
    <label><span>مرجع الدليل <span className="muted">(اختياري)</span></span><input name="evidenceReference" maxLength={200} /></label>
    <label className="full"><span>ملاحظات <span className="muted">(اختياري)</span></span><textarea name="notes" maxLength={2000} /></label>
    <p className="muted full">التعريف اختياري ولا ينشئ رأسًا ولا ينقل رأسًا بين الدفعات. أثره على سجل العدد الموثق في GF-022 يساوي صفرًا.</p>
    <SubmitResult state={state} pending={pending} label="تعريف الحيوان" />
  </form>;
}

export function HealthEventForm({ cohorts, animals, products, commandNonce, ...context }: Context & Readonly<{
  cohorts: readonly CohortRead[]; animals: readonly AnimalRead[]; products: readonly MedicineProductRead[];
}>) {
  const [state, action, pending] = useActionState(recordHealthEvent, initialState);
  const [eventType, setEventType] = useState<(typeof HEALTH_EVENT_TYPES)[number]>('OBSERVATION');
  const key = useCommandIdempotencyKey('ls23-health', state, commandNonce);
  if (cohorts.length === 0) return <p className="muted">لا توجد دفعة تشغيلية نشطة لتسجيل واقعة صحية.</p>;
  const administration = eventType === 'TREATMENT' || eventType === 'VACCINATION';
  return <form action={action} className="form-grid">
    <CommandFields {...context} idempotencyKey={key} />
    <label><span>الدفعة</span><CohortSelect cohorts={cohorts} /></label>
    <label><span>الحيوان المعرّف <span className="muted">(اختياري)</span></span><select name="animalId" defaultValue=""><option value="">الدفعة كاملة/بدون هوية فردية</option>{animals.map((a) => <option key={a.id} value={a.id}>{a.identifier_value} · {a.cohort_reference}</option>)}</select></label>
    <label><span>نوع الواقعة</span><select name="eventType" value={eventType} onChange={(e) => setEventType(e.target.value as typeof eventType)}>{HEALTH_EVENT_TYPES.map((v) => <option key={v} value={v}>{HEALTH_EVENT_LABEL[v]}</option>)}</select></label>
    {!administration ? <>
      <label><span>تصنيف الحالة <span className="muted">(مطلوب للتشخيص)</span></span><select name="conditionClassification" defaultValue=""><option value="">غير مصنف</option>{CONDITION_CLASSIFICATIONS.map((v) => <option key={v} value={v}>{CONDITION_LABEL[v]}</option>)}</select></label>
      <label><span>الحالة/التشخيص</span><input name="conditionName" required maxLength={200} /></label>
    </> : <>
      <label><span>المنتج</span><select name="medicineProductId" required><option value="">اختر منتجًا</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} · {MEDICINE_PRODUCT_KIND_LABEL[p.product_kind]}</option>)}</select></label>
      <label><span>الجرعة</span><input name="doseQuantity" inputMode="decimal" required /></label>
      <label><span>وحدة الجرعة</span><select name="doseUnit">{DOSE_UNITS.map((v) => <option key={v} value={v}>{DOSE_UNIT_LABEL[v]}</option>)}</select></label>
      <label><span>طريق الإعطاء</span><select name="administrationRoute">{ADMINISTRATION_ROUTES.map((v) => <option key={v} value={v}>{ADMINISTRATION_ROUTE_LABEL[v]}</option>)}</select></label>
    </>}
    <label><span>وقت الواقعة/الإعطاء</span><input name="effectiveAt" type="datetime-local" required /></label>
    <label><span>المنفذ/المختص</span><input name="practitionerName" required minLength={2} maxLength={160} /></label>
    <label><span>مرجع الدليل <span className="muted">(اختياري)</span></span><input name="evidenceReference" maxLength={200} /></label>
    <label className="full"><span>ملاحظات <span className="muted">(اختياري)</span></span><textarea name="notes" maxLength={2000} /></label>
    <p className="muted full">فترة السحب ونهايتها تُثبتان من مرجع المنتج وقت الإعطاء. هذه حقيقة تشغيلية للاستعلام فقط؛ لا يطبق GF-023 قرار بيع أو حظرًا تجاريًا.</p>
    <SubmitResult state={state} pending={pending} label="تسجيل الواقعة الصحية" />
  </form>;
}

export function ReproductionForm({ cohorts, animals, herds, sites, commandNonce, ...context }: Context & Readonly<{
  cohorts: readonly CohortRead[]; animals: readonly AnimalRead[];
  herds: readonly HerdRead[]; sites: readonly SiteRead[];
}>) {
  const [state, action, pending] = useActionState(recordReproductionEvent, initialState);
  const [eventType, setEventType] = useState<(typeof REPRODUCTION_EVENT_TYPES)[number]>('HEAT');
  const key = useCommandIdempotencyKey('ls23-repro', state, commandNonce);
  if (cohorts.length === 0) return <p className="muted">لا توجد دفعة تشغيلية نشطة لتسجيل واقعة تكاثر.</p>;
  const birth = eventType === 'BIRTH_OUTCOME';
  return <form action={action} className="form-grid">
    <CommandFields {...context} idempotencyKey={key} />
    <label><span>الدفعة</span><CohortSelect cohorts={cohorts} /></label>
    <label><span>حيوان موضوع الواقعة <span className="muted">(اختياري)</span></span><select name="subjectAnimalId" defaultValue=""><option value="">واقعة على مستوى الدفعة</option>{animals.map((a) => <option key={a.id} value={a.id}>{a.identifier_value} · {a.cohort_reference}</option>)}</select></label>
    <label><span>نوع الواقعة</span><select name="eventType" value={eventType} onChange={(e) => setEventType(e.target.value as typeof eventType)}>{REPRODUCTION_EVENT_TYPES.map((v) => <option key={v} value={v}>{REPRODUCTION_EVENT_LABEL[v]}</option>)}</select></label>
    <label><span>عدد الحالات/الأمهات</span><input name="subjectCount" inputMode="numeric" pattern="[1-9][0-9]*" defaultValue="1" required /></label>
    {eventType === 'BREEDING_SERVICE' ? <label><span>طريقة الخدمة</span><select name="serviceMethod">{SERVICE_METHODS.map((v) => <option key={v} value={v}>{SERVICE_METHOD_LABEL[v]}</option>)}</select></label> : null}
    {eventType === 'PREGNANCY_CHECK' ? <>
      <label><span>نتيجة الفحص</span><select name="pregnancyStatus">{PREGNANCY_STATUSES.map((v) => <option key={v} value={v}>{PREGNANCY_STATUS_LABEL[v]}</option>)}</select></label>
      <label><span>تاريخ الولادة المتوقع <span className="muted">(للحمل الموجب فقط)</span></span><input name="expectedBirthDate" type="date" /></label>
    </> : null}
    {birth ? <>
      <label><span>المواليد الأحياء المرصودة</span><input name="observedLiveBirthCount" inputMode="numeric" pattern="[0-9]+" defaultValue="0" required /></label>
      <label><span>المواليد غير الأحياء</span><input name="stillbirthCount" inputMode="numeric" pattern="[0-9]+" defaultValue="0" required /></label>
      <label className="full"><span>أثر العدد</span><select name="birthQuantityEffect">{BIRTH_QUANTITY_EFFECTS.map((v) => <option key={v} value={v}>{BIRTH_QUANTITY_EFFECT_LABEL[v]}</option>)}</select></label>
      <label><span>مرجع دفعة المواليد <span className="muted">(اختياري)</span></span><input name="offspringCohortReference" maxLength={100} placeholder="مثال: مواليد-2026-01" /></label>
      <label><span>قطيع المواليد</span><select name="offspringHerdId" defaultValue=""><option value="">بدون دفعة مواليد</option>{herds.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
      <label><span>موقع المواليد</span><select name="offspringSiteId" defaultValue=""><option value="">بدون دفعة مواليد</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label><span>الأم المعرّفة <span className="muted">(اختياري)</span></span><select name="damAnimalId" defaultValue=""><option value="">غير محددة</option>{animals.filter((a) => a.sex === 'FEMALE').map((a) => <option key={a.id} value={a.id}>{a.identifier_value}</option>)}</select></label>
      <label><span>الأب المعرّف <span className="muted">(اختياري)</span></span><select name="sireAnimalId" defaultValue=""><option value="">غير محدد</option>{animals.filter((a) => a.sex === 'MALE').map((a) => <option key={a.id} value={a.id}>{a.identifier_value}</option>)}</select></label>
    </> : null}
    {eventType === 'WEANING' ? <label><span>عدد المفطوم</span><input name="weanedCount" inputMode="numeric" pattern="[1-9][0-9]*" required /></label> : null}
    <label><span>وقت الواقعة</span><input name="effectiveAt" type="datetime-local" required /></label>
    <label><span>المنفذ</span><input name="performedByName" required minLength={2} maxLength={160} /></label>
    <label><span>مرجع الدليل <span className="muted">(اختياري)</span></span><input name="evidenceReference" maxLength={200} /></label>
    <label className="full"><span>ملاحظات <span className="muted">(اختياري)</span></span><textarea name="notes" maxLength={2000} /></label>
    <p className="muted full">«ملاحظة فقط» لا تغيّر العدد. الخيار المرتبط ينفذ أمر BIRTH القائم في GF-022 مرة واحدة داخل المعاملة نفسها، ثم يحفظ رابط الواقعة؛ لا يوجد سجل ولادات ثانٍ.</p>
    {birth ? <p className="muted full">لو أدخلت مرجع دفعة المواليد مع القطيع والموقع، يُنشأ دفعة مولودة (BORN) وتُسجل فيها المواليد الأحياء، وعدد دفعة الأم لا يتغير. لو تركتها فارغة تُضاف المواليد إلى دفعة الأم كما هو معمول به.</p> : null}
    <SubmitResult state={state} pending={pending} label="تسجيل واقعة التكاثر" />
  </form>;
}

export function FeedItemForm({ commandNonce, ...context }: Context) {
  const [state, action, pending] = useActionState(createFeedItem, initialState);
  const key = useCommandIdempotencyKey('ls23-feed-item', state, commandNonce);
  return <form action={action} className="form-grid">
    <CommandFields {...context} idempotencyKey={key} />
    <label><span>مرجع الصنف</span><input name="itemReference" required maxLength={80} /></label>
    <label><span>اسم العلف</span><input name="name" required minLength={2} maxLength={160} /></label>
    <label><span>الفئة</span><select name="feedCategory">{FEED_CATEGORIES.map((v) => <option key={v} value={v}>{FEED_CATEGORY_LABEL[v]}</option>)}</select></label>
    <label><span>وحدة الصرف</span><select name="issueUnit">{FEED_UNITS.map((v) => <option key={v} value={v}>{FEED_UNIT_LABEL[v]}</option>)}</select></label>
    <label className="full"><span>ملاحظات <span className="muted">(اختياري)</span></span><textarea name="notes" maxLength={2000} /></label>
    <p className="muted full">مرجع استهلاك فقط؛ لا ينشئ مخزون علف أو مشتريات أو تكلفة.</p>
    <SubmitResult state={state} pending={pending} label="إضافة صنف العلف" />
  </form>;
}

export function FeedIssueForm({ cohorts, items, sources, currency, commandNonce, ...context }: Context & Readonly<{
  cohorts: readonly CohortRead[]; items: readonly FeedItemRead[];
  sources: readonly LivestockCostSourceRead[]; currency: string;
}>) {
  const [state, action, pending] = useActionState(recordFeedIssue, initialState);
  const [unit, setUnit] = useState<'KG' | 'LITER'>(items[0]?.issue_unit ?? 'KG');
  const key = useCommandIdempotencyKey('ls23-feed-issue', state, commandNonce);
  if (cohorts.length === 0 || items.length === 0) return <p className="muted">أضف صنف علف وتأكد من وجود دفعة تشغيلية نشطة قبل تسجيل الصرف.</p>;
  return <form action={action} className="form-grid">
    <CommandFields {...context} idempotencyKey={key} />
    <label><span>الدفعة</span><CohortSelect cohorts={cohorts} /></label>
    <label><span>صنف العلف</span><select name="feedItemId" onChange={(e) => setUnit(items.find((item) => item.id === e.target.value)?.issue_unit ?? 'KG')}>{items.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.item_reference}</option>)}</select></label>
    <label><span>الكمية</span><input name="quantity" inputMode="decimal" required /></label>
    <label><span>الوحدة المعرّفة للصنف</span><output>{FEED_UNIT_LABEL[unit]}</output><input type="hidden" name="unit" value={unit} /></label>
    <label><span>سعر الوحدة</span><input name="unitPrice" inputMode="decimal" required style={{ maxWidth: '100%' }} /></label>
    <label><span>العملة</span><output>{currency}</output><input type="hidden" name="currency" value={currency} /></label>
    <label style={{ minWidth: 0 }}><span>مصدر تكلفة العلف المرحّل</span><select name="sourceJournalLineId" required style={{ width: '100%', minWidth: 0 }}>
      {sources.length === 0
        ? <option value="">لا يوجد سطر تكلفة مثبّت — رحّل مصروف العلف أولًا</option>
        : sources.map((source) => <option key={source.source_journal_line_id} value={source.source_journal_line_id}>{source.description}</option>)}
    </select>
      <small className="muted" style={{ overflowWrap: 'anywhere' }}>{sources.length === 0 ? 'محتاج تثبيت مصروف العلف أولًا.' : `المتاح على السطر الأول: ${formatMinorUnits(sources[0]!.available_amount_minor_units, sources[0]!.currency)}`}</small>
    </label>
    <label><span>وقت الصرف/الاستهلاك</span><input name="effectiveAt" type="datetime-local" required /></label>
    <label><span>منفذ الصرف</span><input name="issuedByName" required minLength={2} maxLength={160} /></label>
    <label><span>بداية فترة التغذية <span className="muted">(اختياري)</span></span><input name="feedingPeriodStart" type="date" /></label>
    <label><span>نهاية فترة التغذية <span className="muted">(اختياري)</span></span><input name="feedingPeriodEnd" type="date" /></label>
    <label><span>مرجع الدليل <span className="muted">(ضروري لحساب FCR)</span></span><input name="evidenceReference" maxLength={200} /></label>
    <label className="full"><span>ملاحظات <span className="muted">(اختياري)</span></span><textarea name="notes" maxLength={2000} /></label>
    <p className="muted full">قيمة الصرف = الكمية × سعر الوحدة، وتتحمّل على الدفعة كتكلفة علف في نفس العملية، بسقف المبلغ المتبقي على سطر التكلفة المرحّل. لو الصرف اتحمّل يدويًا قبل كده بنفس المبلغ يتم الربط بدل التكرار.</p>
    <SubmitResult state={state} pending={pending} label="تسجيل صرف العلف" />
  </form>;
}

export function HealthDueForm({ cohorts, animals, products, commandNonce, ...context }: Context & Readonly<{
  cohorts: readonly CohortRead[]; animals: readonly AnimalRead[]; products: readonly MedicineProductRead[];
}>) {
  const [state, action, pending] = useActionState(scheduleHealthDue, initialState);
  const [dueKind, setDueKind] = useState<(typeof HEALTH_DUE_KINDS)[number]>('VACCINATION');
  const [cohortId, setCohortId] = useState(cohorts[0]?.id ?? '');
  const key = useCommandIdempotencyKey('ls27-due', state, commandNonce);
  if (cohorts.length === 0) return <p className="muted">لا توجد دفعة تشغيلية نشطة لجدولة موعد.</p>;
  const administration = dueKind === 'VACCINATION' || dueKind === 'BOOSTER';
  const vaccines = products.filter((product) => product.product_kind === 'VACCINE');
  const cohortAnimals = animals.filter((animal) => animal.cohort_id === cohortId);
  return <form action={action} className="form-grid">
    <CommandFields {...context} idempotencyKey={key} />
    <label><span>الدفعة</span><select name="cohortId" value={cohortId} onChange={(e) => setCohortId(e.target.value)} required>
      {cohorts.map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.cohort_reference}</option>)}
    </select></label>
    <label><span>الحيوان المعرّف <span className="muted">(اختياري)</span></span><select name="animalId" defaultValue=""><option value="">الدفعة كاملة/بدون هوية فردية</option>{cohortAnimals.map((a) => <option key={a.id} value={a.id}>{a.identifier_value}</option>)}</select></label>
    <label><span>نوع الموعد</span><select name="dueKind" value={dueKind} onChange={(e) => setDueKind(e.target.value as typeof dueKind)}>{HEALTH_DUE_KINDS.map((v) => <option key={v} value={v}>{HEALTH_DUE_KIND_LABEL[v]}</option>)}</select></label>
    <label><span>تاريخ الاستحقاق</span><input name="dueOn" type="date" required /></label>
    {administration ? <label><span>اللقاح</span><select name="medicineProductId" required defaultValue=""><option value="">اختر لقاحًا</option>{vaccines.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.product_reference}</option>)}</select></label> : null}
    <label className="full"><span>أساس الموعد <span className="muted">(بروتوكول/تعليمات الطبيب/قرار إداري)</span></span><input name="basisReference" required minLength={2} maxLength={200} /></label>
    <label className="full"><span>ملاحظات <span className="muted">(اختياري)</span></span><textarea name="notes" maxLength={2000} /></label>
    <p className="muted full">التاريخ يُدخله المنفذ فقط؛ لا يحسبه النظام من بروتوكول ولا يفترض فترة سحب أو فترة تجفيف.</p>
    <SubmitResult state={state} pending={pending} label="جدولة الموعد" />
  </form>;
}

export function HealthDueCloseForm({ item, healthEvents, commandNonce, ...context }: Context & Readonly<{
  item: HealthDueItemRead; healthEvents: readonly HealthEventRead[];
}>) {
  const [state, action, pending] = useActionState(closeHealthDue, initialState);
  const [closureKind, setClosureKind] = useState<'COMPLETED' | 'CANCELED'>('COMPLETED');
  const key = useCommandIdempotencyKey(`ls27-due-close-${item.id}`, state, commandNonce);
  const needsEvent = closureKind === 'COMPLETED' && (item.due_kind === 'VACCINATION' || item.due_kind === 'BOOSTER');
  const vaccinations = healthEvents.filter((event) => event.event_type === 'VACCINATION'
    && event.cohort_id === item.cohort_id
    && (item.animal_id ? event.animal_id === item.animal_id : true));
  return <form action={action} className="form-grid">
    <CommandFields {...context} idempotencyKey={key} />
    <input type="hidden" name="dueItemId" value={item.id} />
    <label><span>الإغلاق</span><select name="closureKind" value={closureKind} onChange={(e) => setClosureKind(e.target.value as typeof closureKind)}>{HEALTH_DUE_CLOSURE_KINDS.map((v) => <option key={v} value={v}>{HEALTH_DUE_CLOSURE_LABEL[v]}</option>)}</select></label>
    <label><span>تاريخ التنفيذ/الإلغاء</span><input name="closedOn" type="date" required /></label>
    <label><span>المنفذ</span><input name="closedByName" required minLength={2} maxLength={160} /></label>
    {needsEvent ? <label className="full"><span>واقعة التطعيم المسجلة</span><select name="healthEventId" required defaultValue=""><option value="">اختر واقعة تطعيم لهذه الدفعة</option>{vaccinations.map((event) => <option key={event.id} value={event.id}>{HEALTH_EVENT_LABEL[event.event_type]} · {new Date(event.effective_at).toLocaleDateString('ar-EG')} · {event.product_name ?? ''}</option>)}</select></label> : null}
    <label><span>مرجع الدليل <span className="muted">(اختياري)</span></span><input name="evidenceReference" maxLength={200} /></label>
    <label className="full"><span>ملاحظات <span className="muted">(اختياري)</span></span><textarea name="notes" maxLength={2000} /></label>
    <p className="muted full">إغلاق التطعيم يربط واقعة التطعيم المسجلة فعلاً؛ الإلغاء يحتاج سببًا في الملاحظات ولا يغيّر أي عدد.</p>
    <SubmitResult state={state} pending={pending} label="إغلاق الموعد" />
  </form>;
}
