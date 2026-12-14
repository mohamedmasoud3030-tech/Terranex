import { KeypadNumberField } from '../components/KeypadNumberField';
import React, { useEffect, useState } from 'react';
import { DateField } from '../components/DateField';
import { AlertTriangle, Baby, Check, Plus } from 'lucide-react';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { PageHero } from '../components/PageHero';
import { farmRepo } from '../data/repository';
import { getTodayIsoDate, getUpcomingBirthAlerts } from '../domain/calculations';
import type {
  Animal,
  AnimalSex,
  BirthAlert,
  Breeding,
  FarmSettings,
  MotherBreedingAnalytics,
} from '../domain/types';
import {
  formatDateNumeric,
  formatArabicDate,
  formatNumber,
  pregnancyStatusLabel,
  speciesSingleLabel,
} from '../utils/formatters';
import { speciesColors } from '../utils/colors';

interface BreedingScreenProps {
  refreshTick: number;
  onOpenAnimal: (animalId: string) => void;
  onDataChanged: () => void;
}

export const BreedingScreen: React.FC<BreedingScreenProps> = ({
  refreshTick,
  onOpenAnimal,
  onDataChanged,
}) => {
  const [breedings, setBreedings] = useState<Breeding[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [mothers, setMothers] = useState<MotherBreedingAnalytics[]>([]);
  const [settings, setSettings] = useState<FarmSettings | null>(null);
  const [alerts, setAlerts] = useState<BirthAlert[]>([]);
  const [tab, setTab] = useState<'active' | 'mothers' | 'pending' | 'history'>('active');

  const [showInsemModal, setShowInsemModal] = useState(false);
  const [birthTarget, setBirthTarget] = useState<Breeding | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [femaleId, setFemaleId] = useState('');
  const [insemDate, setInsemDate] = useState(getTodayIsoDate());
  const [sireInfo, setSireInfo] = useState('');

  const [birthDate, setBirthDate] = useState(getTodayIsoDate());
  const [newborns, setNewborns] = useState<
    Array<{ ear_tag: string; sex: AnimalSex; birth_weight_kg: string; estimated_value: string }>
  >([{ ear_tag: '', sex: 'female', birth_weight_kg: '', estimated_value: '' }]);

  useEffect(() => {
    let active = true;
    const today = getTodayIsoDate();
    Promise.all([
      farmRepo.getBreedings(),
      farmRepo.getAnimals(),
      farmRepo.getMotherAnalyticsList(),
      farmRepo.getSettings(),
    ]).then(([b, a, m, s]) => {
      if (!active) return;
      setBreedings(b.slice().sort((x, y) => x.expected_birth_date.localeCompare(y.expected_birth_date)));
      setAnimals(a);
      setMothers(m);
      setSettings(s);
      setAlerts(getUpcomingBirthAlerts(b, a, s, today));
      const presentFemales = a.filter((x) => x.status === 'present' && x.sex === 'female');
      if (presentFemales.length > 0 && !femaleId) {
        setFemaleId(presentFemales[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const animalMap = new Map(animals.map((a) => [a.id, a]));
  const presentFemales = animals.filter((a) => a.status === 'present' && a.sex === 'female');

  const handleRecordInsemination = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await farmRepo.recordInsemination({
        animal_id: femaleId,
        insemination_date: insemDate,
        sire_info: sireInfo,
      });
      setSireInfo('');
      setShowInsemModal(false);
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل التلقيح');
    }
  };

  const handleStatusUpdate = async (
    breedingId: string,
    status: 'confirmed' | 'negative' | 'aborted',
  ) => {
    await farmRepo.updatePregnancyStatus({ breeding_id: breedingId, status });
    onDataChanged();
  };

  const handleRecordBirth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!birthTarget) return;
    setErrorMsg(null);
    try {
      await farmRepo.recordBirth({
        breeding_id: birthTarget.id,
        birth_date: birthDate,
        newborns: newborns.map((nb) => ({
          ear_tag: nb.ear_tag,
          sex: nb.sex,
          birth_weight_kg: nb.birth_weight_kg ? Number(nb.birth_weight_kg) : null,
          estimated_value: nb.estimated_value ? Number(nb.estimated_value) : null,
        })),
      });
      setBirthTarget(null);
      setNewborns([{ ear_tag: '', sex: 'female', birth_weight_kg: '', estimated_value: '' }]);
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الولادة');
    }
  };

  const filtered = breedings.filter((b) => {
    if (tab === 'active') return b.pregnancy_status === 'confirmed';
    if (tab === 'pending') return b.pregnancy_status === 'pending';
    return (
      b.pregnancy_status === 'born' ||
      b.pregnancy_status === 'aborted' ||
      b.pregnancy_status === 'negative'
    );
  });

  const activePregnancies = breedings.filter((b) => b.pregnancy_status === 'confirmed');
  const pendingPregnancies = breedings.filter((b) => b.pregnancy_status === 'pending');
  const closedPregnancies = breedings.filter(
    (b) =>
      b.pregnancy_status === 'born' ||
      b.pregnancy_status === 'aborted' ||
      b.pregnancy_status === 'negative',
  );
  const nearestBirth = activePregnancies
    .map((b) => b.expected_birth_date)
    .filter(Boolean)
    .sort()[0];

  return (
    <div className="space-y-6">
      <PageHero
        kicker="حوامل مؤكد"
        value={formatNumber(activePregnancies.length)}
        unit="رأس"
        chip={`${formatNumber(presentFemales.length)} أنثى موجودة`}
        stats={[
          { value: formatNumber(pendingPregnancies.length), label: 'في انتظار التأكيد' },
          { value: formatNumber(closedPregnancies.length), label: 'منتهية' },
          { value: formatNumber(animals.filter((a) => a.status === 'present' && a.sex === 'male').length), label: 'ذكور' },
        ]}
        footer={
          <span>
            {nearestBirth ? `أقرب ولادة متوقعة ${formatArabicDate(nearestBirth)}` : 'مفيش ولادات متوقعة مسجلة'}
          </span>
        }
      />

      <div className="page-head">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#141C16]">التربية والتناسل والأمهات</h2>
          {settings && (
            <p className="text-xs sm:text-sm text-[#2F3A32] mt-0.5">
              مدد الحمل: أبقار {settings.cow_gestation_days} يوم · جاموس {settings.buffalo_gestation_days} يوم · أغنام {settings.sheep_gestation_days} يوم
            </p>
          )}
        </div>

        <div className="btn-row">
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setShowInsemModal(true);
            }}
            className="btn btn-primary"
          >
            <Plus className="w-4 h-4" />
            <span>تسجيل تلقيح</span>
          </button>
        </div>
      </div>

      {alerts.length > 0 && (
        <section className="rounded-2xl bg-[#FFF7ED] border border-[#F97316] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-[#C2410C] font-bold text-base">
            <Baby className="w-5 h-5" />
            <span>تنبيهات الولادات القريبة ({formatNumber(alerts.length)})</span>
          </div>
          <div className="divide-y divide-[#FED7AA]">
            {alerts.map((al) => (
              <div
                key={al.breeding.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => onOpenAnimal(al.animal.id)}
                    className="font-mono font-bold text-base text-[#141C16] underline underline-offset-4"
                  >
                    {al.animal.ear_tag}
                  </button>
                  <span className="text-sm font-medium text-[#2F3A32] mr-2">
                    · {speciesSingleLabel(al.animal.species)} · المتوقع:{' '}
                    {formatArabicDate(al.breeding.expected_birth_date)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-sm font-bold tabular-nums ${
                      al.isOverdue ? 'text-[#C81E1E]' : 'text-[#C2410C]'
                    }`}
                  >
                    {al.isOverdue
                      ? `متأخرة ${formatNumber(Math.abs(al.daysRemaining))} يوم`
                      : `باقي ${formatNumber(al.daysRemaining)} يوم`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setBirthTarget(al.breeding);
                    }}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#15693E] text-white text-xs font-bold whitespace-nowrap"
                  >
                    تسجيل ولادة
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E2E6DF] rounded-xl w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setTab('active')}
          className={`min-h-[40px] px-3.5 py-1.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === 'active' ? 'bg-[#15693E] text-white' : 'text-[#2F3A32]'
          }`}
        >
          حمل مؤكد
        </button>
        <button
          type="button"
          onClick={() => setTab('mothers')}
          className={`min-h-[40px] px-3.5 py-1.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === 'mothers' ? 'bg-[#15693E] text-white' : 'text-[#2F3A32]'
          }`}
        >
          كفاءة الأمهات والاستبعاد
        </button>
        <button
          type="button"
          onClick={() => setTab('pending')}
          className={`min-h-[40px] px-3.5 py-1.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === 'pending' ? 'bg-[#15693E] text-white' : 'text-[#2F3A32]'
          }`}
        >
          بانتظار الفحص
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`min-h-[40px] px-3.5 py-1.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === 'history' ? 'bg-[#15693E] text-white' : 'text-[#2F3A32]'
          }`}
        >
          السجل المنتهي
        </button>
      </div>

      {tab === 'mothers' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {mothers.map((m) => (
            <div
              key={m.animal.id}
              className={`rounded-2xl bg-white border p-5 space-y-3 ${
                m.cullingCandidate ? 'border-[#FECACA] bg-[#FEF2F2]/40' : 'border-[#E2E6DF]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenAnimal(m.animal.id)}
                  className="text-right"
                >
                  <span className="font-mono font-bold text-lg text-[#141C16] underline underline-offset-4">
                    {m.animal.ear_tag}
                  </span>
                  <span className="text-sm text-[#2F3A32] mr-2">
                    · {speciesSingleLabel(m.animal.species)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await farmRepo.toggleCullingFlag(m.animal.id, !m.animal.culling_flagged);
                    onDataChanged();
                  }}
                  className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold ${
                    m.animal.culling_flagged
                      ? 'bg-[#C81E1E] text-white'
                      : 'border border-[#E2E6DF] bg-white text-[#2F3A32]'
                  }`}
                >
                  {m.animal.culling_flagged ? 'إلغاء ترشيح الاستبعاد' : 'ترشيح للاستبعاد'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 text-sm pt-2 border-t border-[#E2E6DF]">
                <div>
                  <div className="text-xs text-[#2F3A32]">المسافة بين الولادتين</div>
                  <div className="font-bold text-[#141C16] tabular-nums mt-0.5">
                    {m.latestCalvingIntervalDays !== null
                      ? `${formatNumber(m.latestCalvingIntervalDays)} يوم`
                      : 'ولادة واحدة أو أقل'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#2F3A32]">عدد المواليد</div>
                  <div className="font-bold text-[#15693E] tabular-nums mt-0.5">
                    {formatNumber(m.offspringCount)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#2F3A32]">عدد الولادات</div>
                  <div className="font-bold text-[#141C16] tabular-nums mt-0.5">
                    {formatNumber(m.birthsCount)}
                  </div>
                </div>
              </div>

              {m.cullingCandidate && (
                <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-xs text-[#C81E1E] space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>مرشحة للاستبعاد:</span>
                  </div>
                  <ul className="list-disc list-inside space-y-0.5">
                    {m.cullingReasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-[#E2E6DF] divide-y divide-[#E2E6DF]">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#2F3A32]">لا توجد سجلات في هذا القسم.</div>
          ) : (
            filtered.map((b) => {
              const mother = animalMap.get(b.animal_id);
              return (
                <div
                  key={b.id}
                  className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4"
                  style={{
                    boxShadow: mother
                      ? `inset -4px 0 0 ${speciesColors[mother.species].dot}`
                      : undefined,
                  }}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      {mother ? (
                        <button
                          type="button"
                          onClick={() => onOpenAnimal(mother.id)}
                          className="font-mono font-bold text-base text-[#141C16] underline underline-offset-4"
                        >
                          {mother.ear_tag}
                        </button>
                      ) : (
                        <span className="font-bold text-sm">رأس محذوفة</span>
                      )}
                      <span className="text-[#2F3A32]">·</span>
                      <span
                        className="text-sm font-bold"
                        style={{ color: mother ? speciesColors[mother.species].text : undefined }}
                      >
                        {mother ? speciesSingleLabel(mother.species) : ''}
                      </span>
                      <span className="text-[#2F3A32]">·</span>
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded-lg border ${
                          b.pregnancy_status === 'confirmed'
                            ? 'bg-[#F0F7F3] border-[#CBE4D4] text-[#15693E]'
                            : b.pregnancy_status === 'pending'
                              ? 'bg-[#FFF7ED] border-[#FED7AA] text-[#C2410C]'
                              : 'bg-[#EEF3F6] border-[#CBD9E2] text-[#3F5A6B]'
                        }`}
                      >
                        {pregnancyStatusLabel(b.pregnancy_status)}
                      </span>
                    </div>
                    <div className="text-xs text-[#2F3A32] mt-1">
                      التلقيح: {formatArabicDate(b.insemination_date)} · المتوقع:{' '}
                      {formatArabicDate(b.expected_birth_date)}
                      {b.sire_info ? ` · ${b.sire_info}` : ''}
                    </div>
                  </div>

                  {b.pregnancy_status === 'pending' && (
                    <div className="btn-row w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => handleStatusUpdate(b.id, 'confirmed')}
                        className="btn btn-primary"
                      >
                        <Check className="w-4 h-4" />
                        <span>تأكيد الحمل</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusUpdate(b.id, 'negative')}
                        className="btn btn-secondary"
                      >
                        نفي الحمل
                      </button>
                    </div>
                  )}

                  {b.pregnancy_status === 'confirmed' && (
                    <div className="btn-row w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setBirthTarget(b);
                        }}
                        className="btn btn-primary"
                      >
                        تسجيل ولادة
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusUpdate(b.id, 'aborted')}
                        className="btn"
                        style={{ background: '#FEF2F2', borderColor: '#FECACA', color: '#C81E1E' }}
                      >
                        إجهاض
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Insemination Bottom Sheet */}
      <BottomSheetModal
        isOpen={showInsemModal}
        onClose={() => setShowInsemModal(false)}
        title="تسجيل تلقيح جديد"
        maxWidthClass="sm:max-w-md"
        footer={
          <button
            type="submit"
            form="breeding-insem-form"
            className="w-full min-h-[50px] rounded-xl bg-[#15693E] text-white text-base font-bold"
          >
            حفظ التلقيح
          </button>
        }
      >
        <form id="breeding-insem-form" onSubmit={handleRecordInsemination} className="space-y-3">
          {errorMsg && (
            <div className="rounded-xl bg-[#FEF2F2] p-3 text-sm font-bold text-[#C81E1E]">
              {errorMsg}
            </div>
          )}
          <div>
            <label className="block text-sm font-semibold text-[#2F3A32] mb-1">الأم *</label>
            <select
              required
              value={femaleId}
              onChange={(e) => setFemaleId(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            >
              {presentFemales.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.ear_tag} · {speciesSingleLabel(f.species)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold text-[#2F3A32] mb-1">تاريخ التلقيح</label>
            <DateField value={insemDate} onChange={setInsemDate} size="md" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-[#2F3A32] mb-1">بيانات الطلوقة</label>
            <input
              type="text"
              value={sireInfo}
              onChange={(e) => setSireInfo(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            />
          </div>
        </form>
      </BottomSheetModal>

      {/* Birth Bottom Sheet */}
      <BottomSheetModal
        isOpen={Boolean(birthTarget)}
        onClose={() => setBirthTarget(null)}
        title={
          birthTarget
            ? `تسجيل ولادة · الأم ${animalMap.get(birthTarget.animal_id)?.ear_tag ?? ''}`
            : 'تسجيل ولادة'
        }
        footer={
          <button
            type="submit"
            form="breeding-birth-form"
            className="w-full min-h-[50px] rounded-xl bg-[#15693E] text-white text-base font-bold"
          >
            حفظ الولادة
          </button>
        }
      >
        <form id="breeding-birth-form" onSubmit={handleRecordBirth} className="space-y-4">
          {errorMsg && (
            <div className="rounded-xl bg-[#FEF2F2] p-3 text-sm font-bold text-[#C81E1E]">
              {errorMsg}
            </div>
          )}
          <div>
            <label className="block text-sm font-semibold text-[#2F3A32] mb-1">تاريخ الولادة</label>
            <DateField value={birthDate} onChange={setBirthDate} size="md" />
          </div>

          <div className="space-y-3">
            {newborns.map((nb, idx) => (
              <div key={idx} className="p-3 rounded-xl bg-[#F7F8F6] border border-[#E2E6DF] space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <KeypadNumberField
                    label="رقم الأذن *"
                    value={nb.ear_tag}
                    onChange={(v) => {
                      const next = [...newborns];
                      next[idx].ear_tag = v;
                      setNewborns(next);
                    }}
                  />
                  <select
                    value={nb.sex}
                    onChange={(e) => {
                      const next = [...newborns];
                      next[idx].sex = e.target.value as AnimalSex;
                      setNewborns(next);
                    }}
                    className="min-h-[46px] px-3 rounded-xl border border-[#E2E6DF] bg-white text-base"
                  >
                    <option value="female">أنثى</option>
                    <option value="male">ذكر</option>
                  </select>
                  <div className="col-span-2">
                    <KeypadNumberField
                      label="الوزن"
                      suffix="كجم"
                      value={nb.birth_weight_kg}
                      onChange={(v) => {
                        const next = [...newborns];
                        next[idx].birth_weight_kg = v;
                        setNewborns(next);
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setNewborns([
                  ...newborns,
                  { ear_tag: '', sex: 'male', birth_weight_kg: '', estimated_value: '' },
                ])
              }
              className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E2E6DF] text-sm font-bold text-[#15693E]"
            >
              + إضافة مولود آخر
            </button>
          </div>
        </form>
      </BottomSheetModal>
    </div>
  );
};
