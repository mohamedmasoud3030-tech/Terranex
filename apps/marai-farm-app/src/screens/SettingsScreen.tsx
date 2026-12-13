import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Cloud,
  Eye,
  FileDown,
  FileText,
  LogIn,
  LogOut,
  Printer,
  RefreshCw,
  RotateCcw,
  UserPlus,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ReportDocument } from '../components/ReportDocument';
import { farmRepo, type SyncStatusInfo } from '../data/repository';
import type { FarmSettings } from '../domain/types';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  signInOwner,
  signOutOwner,
  signUpOwner,
} from '../lib/supabase';
import { formatDateTime, formatNumber } from '../utils/formatters';
import {
  buildFarmReportSnapshot,
  getReportTitle,
  type FarmReportSnapshot,
  type ReportType,
} from '../utils/reportBuilder';

interface SettingsScreenProps {
  isOnline: boolean;
  refreshTick: number;
  onManualSync: () => Promise<string>;
  onResetDemo: () => Promise<void>;
  onDataChanged: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  isOnline,
  refreshTick,
  onManualSync,
  onResetDemo,
  onDataChanged,
}) => {
  const [syncInfo, setSyncInfo] = useState<SyncStatusInfo | null>(null);
  const [settings, setSettings] = useState<FarmSettings | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  // Supabase Owner Auth
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authMsg, setAuthMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Farm Settings
  const [cowDays, setCowDays] = useState('283');
  const [buffaloDays, setBuffaloDays] = useState('310');
  const [sheepDays, setSheepDays] = useState('150');
  const [largeAlert, setLargeAlert] = useState('30');
  const [sheepAlert, setSheepAlert] = useState('14');
  const [stalledDays, setStalledDays] = useState('14');
  const [stalledCattleAdg, setStalledCattleAdg] = useState('0.3');
  const [stalledSheepAdg, setStalledSheepAdg] = useState('0.08');

  // Reports (PDF & Direct Print)
  const [selectedReport, setSelectedReport] = useState<ReportType>('full');
  const [reportSnapshot, setReportSnapshot] = useState<FarmReportSnapshot | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [printSnapshot, setPrintSnapshot] = useState<FarmReportSnapshot | null>(null);
  const [reportBusy, setReportBusy] = useState<'pdf' | 'preview' | 'print' | null>(null);
  const [reportMsg, setReportMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([farmRepo.getSyncStatus(), farmRepo.getSettings()]).then(([sync, s]) => {
      if (!active) return;
      setSyncInfo(sync);
      setSettings(s);
      setCowDays(String(s.cow_gestation_days));
      setBuffaloDays(String(s.buffalo_gestation_days));
      setSheepDays(String(s.sheep_gestation_days));
      setLargeAlert(String(s.large_birth_alert_days));
      setSheepAlert(String(s.sheep_birth_alert_days));
      setStalledDays(String(s.stalled_weight_min_days));
      setStalledCattleAdg(String(s.stalled_cattle_min_adg_kg));
      setStalledSheepAdg(String(s.stalled_sheep_min_adg_kg));
    });

    const client = getSupabaseClient();
    if (client) {
      client.auth.getUser().then(({ data }) => {
        if (active) setCloudUser(data.user ?? null);
      });
    }

    return () => {
      active = false;
    };
  }, [refreshTick]);

  useEffect(() => {
    const onAfterPrint = () => {
      setPrintSnapshot(null);
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => window.removeEventListener('afterprint', onAfterPrint);
  }, []);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg(null);
    setAuthLoading(true);
    try {
      if (authMode === 'signin') {
        const res = await signInOwner(email, password);
        if (res.error) {
          setAuthMsg({ type: 'err', text: res.error });
        } else {
          setCloudUser(res.user);
          setPassword('');
          const syncText = await onManualSync();
          setAuthMsg({ type: 'ok', text: `تم الدخول بنجاح. ${syncText}` });
          onDataChanged();
        }
      } else {
        const res = await signUpOwner(email, password, ownerName);
        if (res.error) {
          setAuthMsg({ type: 'err', text: res.error });
        } else if (res.needsConfirmation) {
          setAuthMsg({
            type: 'ok',
            text: 'تم إنشاء الحساب. افتح بريدك الإلكتروني لتأكيد الحساب ثم سجّل الدخول.',
          });
        } else {
          setCloudUser(res.user);
          setPassword('');
          const syncText = await onManualSync();
          setAuthMsg({ type: 'ok', text: `تم إنشاء حساب المزرعة. ${syncText}` });
          onDataChanged();
        }
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOutOwner();
    setCloudUser(null);
    setAuthMsg({ type: 'ok', text: 'تم تسجيل الخروج. بياناتك ما زالت محفوظة على الجهاز.' });
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    await farmRepo.updateSettings({
      cow_gestation_days: Number(cowDays) || 283,
      buffalo_gestation_days: Number(buffaloDays) || 310,
      sheep_gestation_days: Number(sheepDays) || 150,
      large_birth_alert_days: Number(largeAlert) || 30,
      sheep_birth_alert_days: Number(sheepAlert) || 14,
      stalled_weight_min_days: Math.max(1, Number(stalledDays) || 14),
      stalled_cattle_min_adg_kg: Math.max(0, Number(stalledCattleAdg) || 0.3),
      stalled_sheep_min_adg_kg: Math.max(0, Number(stalledSheepAdg) || 0.08),
    });
    setSavedMsg('تم حفظ الإعدادات بنجاح.');
    onDataChanged();
  };

  const handlePreviewReport = async () => {
    setReportMsg(null);
    setReportBusy('preview');
    try {
      const snap = await buildFarmReportSnapshot();
      setReportSnapshot(snap);
      setPreviewOpen(true);
    } catch (err) {
      setReportMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر تجهيز المعاينة حالياً.',
      });
    } finally {
      setReportBusy(null);
    }
  };

  const handleExportPdf = async (existingSnap?: FarmReportSnapshot | null) => {
    setReportMsg(null);
    setReportBusy('pdf');
    try {
      const [snap, { exportReportToPdf }] = await Promise.all([
        existingSnap ? Promise.resolve(existingSnap) : buildFarmReportSnapshot(),
        import('../utils/pdfExport'),
      ]);
      setReportSnapshot(snap);
      const fileName = await exportReportToPdf(snap, selectedReport);
      setReportMsg({
        type: 'ok',
        text: `تم حفظ ملف PDF (${fileName}) بنجاح.`,
      });
    } catch (err) {
      setReportMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر تصدير ملف PDF حالياً.',
      });
    } finally {
      setReportBusy(null);
    }
  };

  const handlePrintReport = async (existingSnap?: FarmReportSnapshot | null) => {
    setReportMsg(null);
    setReportBusy('print');
    try {
      const snap = existingSnap ?? (await buildFarmReportSnapshot());
      setReportSnapshot(snap);
      setPrintSnapshot(snap);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          window.print();
          setReportBusy(null);
        });
      });
    } catch (err) {
      setReportMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر تجهيز الطباعة حالياً.',
      });
      setReportBusy(null);
    }
  };

  const reportOptions: Array<{ key: ReportType; title: string; subtitle: string }> = [
    { key: 'full', title: 'التقرير الشامل', subtitle: 'المزرعة + الربحية + الأوزان' },
    { key: 'farm', title: 'تقرير المزرعة', subtitle: 'القطيع والعنابر والعلف' },
    { key: 'profitability', title: 'تقرير الربحية', subtitle: 'التكاليف والمبيعات والأرباح' },
    { key: 'weights', title: 'تقرير الأوزان', subtitle: 'الزيادة ومعدل النمو اليومي' },
  ];

  const printPortalTarget =
    typeof document !== 'undefined' ? document.getElementById('print-report-portal') : null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-[#141C16]">الحساب والإعدادات</h2>
        <p className="text-sm text-[#2F3A32] mt-0.5">
          حساب المالك، الحفظ على السحابة، ومواعيد الولادة والتنبيهات
        </p>
      </div>

      {/* Owner Cloud Account & Backup Sync */}
      <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-[#15693E]" />
            <h3 className="text-base font-bold text-[#141C16]">حساب المالك والحفظ السحابي</h3>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold">
            {isOnline ? (
              <>
                <Wifi className="w-4 h-4 text-[#15693E]" />
                <span className="text-[#15693E]">متصل بالشبكة</span>
              </>
            ) : (
              <>
                <WifiOff className="w-4 h-4 text-[#C2410C]" />
                <span className="text-[#C2410C]">بدون إنترنت (محفوظ على الجهاز)</span>
              </>
            )}
          </span>
        </div>

        {!isSupabaseConfigured ? (
          <div className="rounded-xl bg-[#F7F8F6] border border-[#E2E6DF] p-4 text-sm text-[#2F3A32] space-y-1">
            <div className="font-bold text-[#141C16]">التطبيق يعمل حالياً على هذا الجهاز فقط</div>
            <p>
              يمكنك التسجيل والعمل داخل العنابر بشكل كامل الآن. لتفعيل النسخ الاحتياطي السحابي بين
              الأجهزة، راجع ملف الإعداد <span dir="ltr" className="font-mono text-xs">SUPABASE_SETUP.md</span>.
            </p>
          </div>
        ) : cloudUser ? (
          <div className="rounded-xl bg-[#F0F7F3] border border-[#CBE4D4] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-[#2F3A32]">الحساب المسجل</div>
              <div className="font-bold text-sm text-[#141C16] mt-0.5">{cloudUser.email}</div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const msg = await onManualSync();
                  setSyncMsg(msg);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#15693E] text-white text-sm font-bold flex items-center gap-2"
              >
                <RefreshCw className="w-4 h-4" />
                <span>حفظ على السحابة</span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#E2E6DF] text-xs font-bold text-[#141C16] flex items-center gap-1.5"
              >
                <LogOut className="w-4 h-4" />
                <span>خروج</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleAuthSubmit} className="space-y-3 pt-1">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setAuthMsg(null);
                }}
                className={`min-h-[44px] rounded-xl text-sm font-bold border flex items-center justify-center gap-1.5 ${
                  authMode === 'signin'
                    ? 'bg-[#15693E] text-white border-[#15693E]'
                    : 'bg-[#F7F8F6] border-[#E2E6DF]'
                }`}
              >
                <LogIn className="w-4 h-4" />
                <span>دخول المالك</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signup');
                  setAuthMsg(null);
                }}
                className={`min-h-[44px] rounded-xl text-sm font-bold border flex items-center justify-center gap-1.5 ${
                  authMode === 'signup'
                    ? 'bg-[#15693E] text-white border-[#15693E]'
                    : 'bg-[#F7F8F6] border-[#E2E6DF]'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                <span>حساب مزرعة جديد</span>
              </button>
            </div>

            {authMode === 'signup' && (
              <input
                type="text"
                placeholder="اسم صاحب المزرعة"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              />
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                type="email"
                dir="ltr"
                placeholder="البريد الإلكتروني"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              />
              <input
                required
                type="password"
                dir="ltr"
                minLength={6}
                placeholder="كلمة المرور (6 أحرف على الأقل)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              />
            </div>

            {authMsg && (
              <div
                className={`rounded-xl p-3 text-sm font-semibold ${
                  authMsg.type === 'ok'
                    ? 'bg-[#F0F7F3] text-[#15693E]'
                    : 'bg-[#FEF2F2] text-[#C81E1E]'
                }`}
              >
                {authMsg.text}
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl bg-[#15693E] text-white text-sm font-bold disabled:opacity-60"
            >
              {authLoading
                ? 'جاري التنفيذ...'
                : authMode === 'signin'
                  ? 'تسجيل الدخول وحفظ المزرعة'
                  : 'إنشاء حساب وربط المزرعة'}
            </button>
          </form>
        )}

        {syncInfo && (
          <div className="grid grid-cols-2 gap-3 text-sm pt-2 border-t border-[#E2E6DF]">
            <div>
              <div className="text-xs text-[#2F3A32]">تسجيلات بانتظار الرفع</div>
              <div className="font-bold text-lg text-[#141C16] tabular-nums mt-0.5">
                {formatNumber(syncInfo.pendingCount)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#2F3A32]">آخر حفظ سحابي</div>
              <div className="font-semibold text-[#141C16] mt-0.5">
                {formatDateTime(syncInfo.lastSyncedAt)}
              </div>
            </div>
          </div>
        )}

        {syncMsg && (
          <div className="rounded-xl bg-[#F7F8F6] border border-[#E2E6DF] p-3 text-sm text-[#141C16]">
            {syncMsg}
          </div>
        )}

        <PWAInstallButton variant="full" />
      </section>

      {/* Farm, Profitability & Weights Reports (PDF & Direct Print) */}
      <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-[#15693E] shrink-0" />
            <div>
              <h3 className="text-base font-bold text-[#141C16]">التقارير والطباعة (PDF)</h3>
              <p className="text-xs text-[#2F3A32] mt-0.5">
                صدّر تقارير المزرعة والربحية والأوزان بصيغة PDF أو اطبعها مباشرة
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {reportOptions.map((opt) => {
            const active = selectedReport === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setSelectedReport(opt.key);
                  setReportMsg(null);
                }}
                className={`min-h-[60px] p-3 rounded-xl border text-right transition-colors ${
                  active
                    ? 'bg-[#F0F7F3] border-[#15693E] text-[#15693E]'
                    : 'bg-[#F7F8F6] border-[#E2E6DF] text-[#141C16] hover:bg-[#EFF2EC]'
                }`}
              >
                <div className="text-sm font-extrabold">{opt.title}</div>
                <div className="text-xs text-[#2F3A32] mt-0.5">{opt.subtitle}</div>
              </button>
            );
          })}
        </div>

        {reportMsg && (
          <div
            className={`rounded-xl p-3 text-sm font-semibold ${
              reportMsg.type === 'ok'
                ? 'bg-[#F0F7F3] text-[#15693E]'
                : 'bg-[#FEF2F2] text-[#C81E1E]'
            }`}
          >
            {reportMsg.text}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={reportBusy !== null}
            onClick={() => handleExportPdf()}
            className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#15693E] text-white text-sm font-bold hover:bg-[#115532] disabled:opacity-60 flex items-center justify-center gap-2"
          >
            <FileDown className="w-4 h-4 shrink-0" />
            <span>{reportBusy === 'pdf' ? 'جاري تجهيز PDF...' : 'تصدير PDF'}</span>
          </button>

          <button
            type="button"
            disabled={reportBusy !== null}
            onClick={() => handlePrintReport()}
            className="min-h-[48px] px-4 py-2.5 rounded-xl bg-white border-2 border-[#15693E] text-[#15693E] text-sm font-bold hover:bg-[#F0F7F3] disabled:opacity-60 flex items-center justify-center gap-2"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>{reportBusy === 'print' ? 'جاري تجهيز الطباعة...' : 'طباعة مباشرة'}</span>
          </button>

          <button
            type="button"
            disabled={reportBusy !== null}
            onClick={handlePreviewReport}
            className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#F7F8F6] border border-[#E2E6DF] text-[#141C16] text-sm font-bold hover:bg-[#EFF2EC] disabled:opacity-60 flex items-center justify-center gap-2"
          >
            <Eye className="w-4 h-4 shrink-0" />
            <span>{reportBusy === 'preview' ? 'جاري التحميل...' : 'معاينة التقرير'}</span>
          </button>
        </div>
      </section>

      {/* Gestation & Weight Alert Settings */}
      {settings && (
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-4">
          <h3 className="text-base font-bold text-[#141C16]">مواعيد الحمل وتنبيهات الوزن</h3>
          {savedMsg && (
            <div className="rounded-xl bg-[#F0F7F3] p-3 text-sm font-medium text-[#15693E]">
              {savedMsg}
            </div>
          )}
          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#2F3A32] mb-1">
                  حمل الأبقار (يوم)
                </label>
                <input
                  type="number"
                  value={cowDays}
                  onChange={(e) => setCowDays(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2F3A32] mb-1">
                  حمل الجاموس (يوم)
                </label>
                <input
                  type="number"
                  value={buffaloDays}
                  onChange={(e) => setBuffaloDays(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2F3A32] mb-1">
                  حمل الأغنام (يوم)
                </label>
                <input
                  type="number"
                  value={sheepDays}
                  onChange={(e) => setSheepDays(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2F3A32] mb-1">
                  تنبيه ولادة البقر والجاموس قبل (يوم)
                </label>
                <input
                  type="number"
                  value={largeAlert}
                  onChange={(e) => setLargeAlert(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2F3A32] mb-1">
                  تنبيه ولادة الأغنام قبل (يوم)
                </label>
                <input
                  type="number"
                  value={sheepAlert}
                  onChange={(e) => setSheepAlert(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2F3A32] mb-1">
                  أيام متابعة توقف الوزن
                </label>
                <input
                  type="number"
                  min="1"
                  value={stalledDays}
                  onChange={(e) => setStalledDays(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2F3A32] mb-1">
                  أقل زيادة يومية للبقر والجاموس (كجم)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.05"
                  value={stalledCattleAdg}
                  onChange={(e) => setStalledCattleAdg(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2F3A32] mb-1">
                  أقل زيادة يومية للأغنام (كجم)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={stalledSheepAdg}
                  onChange={(e) => setStalledSheepAdg(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
            </div>

            <button
              type="submit"
              className="min-h-[46px] px-6 py-2 rounded-xl bg-[#15693E] text-white text-sm font-bold hover:bg-[#115532]"
            >
              حفظ الإعدادات
            </button>
          </form>
        </section>
      )}

      {/* Reset Demo Data */}
      <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#141C16]">بيانات التجربة</h3>
          <p className="text-xs text-[#2F3A32]">
            إرجاع الأرقام والقطيع لحالة التجربة الأولى على هذا الجهاز
          </p>
        </div>
        <button
          type="button"
          onClick={() => setResetConfirmOpen(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E2E6DF] text-xs font-bold text-[#141C16] hover:bg-[#F7F8F6] flex items-center gap-1.5"
        >
          <RotateCcw className="w-4 h-4" />
          <span>إعادة بيانات التجربة</span>
        </button>
      </section>

      {/* Reset demo data confirmation */}
      <BottomSheetModal
        isOpen={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="إعادة بيانات التجربة؟"
        maxWidthClass="sm:max-w-md"
        footer={
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setResetConfirmOpen(false)}
              className="min-h-[48px] rounded-xl bg-white border border-[#E2E6DF] text-[#141C16] font-bold"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={async () => {
                setResetConfirmOpen(false);
                await onResetDemo();
              }}
              className="min-h-[48px] rounded-xl bg-[#C81E1E] text-white font-bold"
            >
              أيوة، امسح وأعد التجربة
            </button>
          </div>
        }
      >
        <p className="text-sm leading-relaxed text-[#2F3A32]">
          ده هيمسح كل السجلات على الجهاز — الرؤوس والأوزان والمصروفات والمبيعات — ويرجّع بيانات
          التجربة الأصلية. الخطوة دي مفيش رجوع فيها.
        </p>
        <p className="mt-2 text-xs font-bold text-[#B42318]">
          لو عندك بيانات حقيقية، نزّل نسخة احتياطية الأول.
        </p>
      </BottomSheetModal>

      {/* Report Preview Bottom Sheet Modal */}
      <BottomSheetModal
        isOpen={previewOpen && Boolean(reportSnapshot)}
        onClose={() => setPreviewOpen(false)}
        title={getReportTitle(selectedReport)}
        maxWidthClass="sm:max-w-3xl"
        footer={
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={reportBusy !== null}
              onClick={() => handleExportPdf(reportSnapshot)}
              className="min-h-[48px] px-4 rounded-xl bg-[#15693E] text-white text-sm font-bold hover:bg-[#115532] disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <FileDown className="w-4 h-4 shrink-0" />
              <span>{reportBusy === 'pdf' ? 'جاري التصدير...' : 'تحميل PDF'}</span>
            </button>
            <button
              type="button"
              disabled={reportBusy !== null}
              onClick={() => handlePrintReport(reportSnapshot)}
              className="min-h-[48px] px-4 rounded-xl bg-white border-2 border-[#15693E] text-[#15693E] text-sm font-bold hover:bg-[#F0F7F3] disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>{reportBusy === 'print' ? 'جاري الطباعة...' : 'طباعة مباشرة'}</span>
            </button>
          </div>
        }
      >
        {reportSnapshot && (
          <ReportDocument snapshot={reportSnapshot} reportType={selectedReport} />
        )}
      </BottomSheetModal>

      {/* Dedicated A4 Print Portal */}
      {printPortalTarget &&
        printSnapshot &&
        createPortal(
          <ReportDocument snapshot={printSnapshot} reportType={selectedReport} />,
          printPortalTarget,
        )}
    </div>
  );
};
