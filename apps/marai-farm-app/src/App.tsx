import React, { useCallback, useEffect, useState } from 'react';
import {
  Baby,
  CheckSquare,
  ClipboardCheck,
  Cloud,
  CloudOff,
  Menu,
  Package,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Warehouse,
  WifiOff,
  X,
} from 'lucide-react';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QuickRegisterSheet } from './components/QuickRegisterSheet';
import { UndoToast } from './components/UndoToast';
import { farmRepo, type SyncStatusInfo, type UndoToken } from './data/repository';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { getSupabaseClient } from './lib/supabase';
import { AnimalProfileScreen } from './screens/AnimalProfileScreen';
import { BarnsScreen } from './screens/BarnsScreen';
import { BreedingScreen } from './screens/BreedingScreen';
import { DailyCheckScreen } from './screens/DailyCheckScreen';
import { FeedScreen } from './screens/FeedScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { TodayRequiredScreen } from './screens/TodayRequiredScreen';
import { formatNumber } from './utils/formatters';

type TabKey = 'today' | 'barns' | 'daily_check' | 'feed' | 'breeding' | 'settings';

export default function App() {
  const isOnline = useOnlineStatus();
  const [farmName, setFarmName] = useState('مراعي');
  const [activeTab, setActiveTab] = useState<TabKey>('today');
  const [selectedBarnId, setSelectedBarnId] = useState<string | null>(null);
  const [selectedAnimalId, setSelectedAnimalId] = useState<string | null>(null);
  const [dailyCheckBarnId, setDailyCheckBarnId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [undoToken, setUndoToken] = useState<UndoToken | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [syncBannerMsg, setSyncBannerMsg] = useState<string | null>(null);
  const [syncInfo, setSyncInfo] = useState<SyncStatusInfo>({
    pendingCount: 0,
    lastSyncedAt: null,
    queueItems: [],
  });
  const [refreshTick, setRefreshTick] = useState(0);
  const [ready, setReady] = useState(false);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  const handleSavedWithUndo = useCallback(
    (token: UndoToken) => {
      setUndoToken(token);
      triggerRefresh();
    },
    [triggerRefresh],
  );

  const handleApplyUndo = async (token: UndoToken) => {
    setUndoBusy(true);
    try {
      await farmRepo.applyUndo(token);
      setUndoToken(null);
      triggerRefresh();
    } finally {
      setUndoBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      await farmRepo.ensureInitialized();
      const [farm, sync] = await Promise.all([farmRepo.getFarm(), farmRepo.getSyncStatus()]);
      if (!active) return;
      setFarmName(farm.name);
      setSyncInfo(sync);
      setReady(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    farmRepo.getSyncStatus().then(setSyncInfo);
  }, [ready, refreshTick]);

  // Auto-sync on app open, network return, and Supabase sign-in
  useEffect(() => {
    if (!ready || !isOnline) return;
    farmRepo
      .runManualSync(true)
      .then(() => {
        farmRepo.getSyncStatus().then(setSyncInfo);
        triggerRefresh();
      })
      .catch(() => {
        // Keep local queue safely if cloud sync is not ready yet
      });
  }, [ready, isOnline, triggerRefresh]);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    const { data: listener } = client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' && isOnline) {
        farmRepo
          .runManualSync(true)
          .then(() => {
            farmRepo.getSyncStatus().then(setSyncInfo);
            triggerRefresh();
          })
          .catch(() => {});
      }
    });
    return () => {
      listener.subscription.unsubscribe();
    };
  }, [isOnline, triggerRefresh]);

  const handleManualSync = async (): Promise<string> => {
    setSyncingNow(true);
    try {
      const res = await farmRepo.runManualSync(isOnline);
      const updatedSync = await farmRepo.getSyncStatus();
      setSyncInfo(updatedSync);
      if (res.pulled > 0) triggerRefresh();
      return res.message;
    } catch (err) {
      return err instanceof Error ? err.message : 'تعذر الحفظ السحابي حالياً';
    } finally {
      setSyncingNow(false);
    }
  };

  const handleTopSyncTap = async () => {
    const msg = await handleManualSync();
    setSyncBannerMsg(msg);
    window.setTimeout(() => setSyncBannerMsg(null), 4000);
  };

  const handleResetDemo = async () => {
    await farmRepo.resetToDemoData();
    setSelectedAnimalId(null);
    setSelectedBarnId(null);
    setUndoToken(null);
    setActiveTab('today');
    triggerRefresh();
  };

  const navigateTo = (tab: TabKey) => {
    setSelectedAnimalId(null);
    if (tab !== 'barns') setSelectedBarnId(null);
    if (tab !== 'daily_check') setDailyCheckBarnId(null);
    setMoreMenuOpen(false);
    setActiveTab(tab);
  };

  const openAnimal = (animalId: string) => {
    setMoreMenuOpen(false);
    setSelectedAnimalId(animalId);
  };

  const openDailyCheck = (barnId?: string) => {
    setSelectedAnimalId(null);
    setDailyCheckBarnId(barnId ?? null);
    setMoreMenuOpen(false);
    setActiveTab('daily_check');
  };

  const desktopNavItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'today', label: 'اليوم', icon: <CheckSquare className="w-5 h-5" /> },
    { key: 'barns', label: 'الرؤوس', icon: <Warehouse className="w-5 h-5" /> },
    { key: 'daily_check', label: 'الجولة اليومية', icon: <ClipboardCheck className="w-5 h-5" /> },
    { key: 'feed', label: 'العلف', icon: <Package className="w-5 h-5" /> },
    { key: 'breeding', label: 'الولادات', icon: <Baby className="w-5 h-5" /> },
    { key: 'settings', label: 'الإعدادات والحساب', icon: <Settings className="w-5 h-5" /> },
  ];

  const moreDrawerItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'daily_check', label: 'الجولة اليومية', icon: <ClipboardCheck className="w-6 h-6 text-[#15693E]" /> },
    { key: 'feed', label: 'مخزون العلف', icon: <Package className="w-6 h-6 text-[#B45309]" /> },
    { key: 'breeding', label: 'الولادات والتربية', icon: <Baby className="w-6 h-6 text-[#15693E]" /> },
    { key: 'settings', label: 'الحساب والإعدادات', icon: <Settings className="w-6 h-6 text-[#526056]" /> },
  ];

  const isMoreActive =
    moreDrawerItems.some((item) => item.key === activeTab) && !selectedAnimalId;

  return (
    <div className="min-h-screen bg-[#F7F8F6] text-[#141C16] flex flex-col md:flex-row">
      {/* Desktop RTL Sidebar */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col bg-white border-l border-[#E2E6DF] sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-[#E2E6DF] space-y-3">
          <div>
            <div className="font-display text-xl font-extrabold text-[#15693E]">مراعي</div>
            <div className="text-xs text-[#526056] mt-0.5 truncate">{farmName}</div>
          </div>
          <button
            type="button"
            onClick={() => setQuickAddOpen(true)}
            className="w-full min-h-[48px] px-4 rounded-2xl bg-[#15693E] text-white font-bold flex items-center justify-center gap-2 hover:bg-[#115532]"
          >
            <Plus className="w-5 h-5" />
            <span>تسجيل سريع</span>
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {desktopNavItems.map((item) => {
            const active = !selectedAnimalId && activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigateTo(item.key)}
                className={`w-full min-h-[48px] px-4 py-2 rounded-xl flex items-center gap-3 text-sm font-bold transition-colors whitespace-nowrap ${
                  active ? 'bg-[#15693E] text-white' : 'text-[#141C16] hover:bg-[#F7F8F6]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E2E6DF]">
          <PWAInstallButton variant="full" />
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0">
        {/* Top Bar with small Sync Indicator (NOT a main section) */}
        <header className="sticky top-0 z-30 h-14 md:h-16 bg-white/95 backdrop-blur-sm border-b border-[#E2E6DF] px-3 sm:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="md:hidden font-display text-lg font-extrabold text-[#15693E] whitespace-nowrap shrink-0">
              مراعي
            </span>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="min-h-[42px] px-3 sm:px-4 rounded-xl bg-[#F7F8F6] border border-[#E2E6DF] text-xs sm:text-sm text-[#526056] hover:text-[#141C16] flex items-center gap-2 whitespace-nowrap"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span>بحث برقم الأذن</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isOnline && (
              <span
                title="تعمل الآن بدون إنترنت"
                className="flex items-center gap-1 text-[11px] font-bold text-[#B45309] px-2 py-1 rounded-lg bg-[#FFFBEB]"
              >
                <WifiOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">بدون إنترنت</span>
              </span>
            )}
            <button
              type="button"
              onClick={handleTopSyncTap}
              disabled={syncingNow}
              title="حالة الحفظ السحابي — اضغط للمزامنة"
              className="min-h-[40px] px-2.5 rounded-xl text-xs font-bold text-[#526056] hover:bg-[#F7F8F6] flex items-center gap-1.5 whitespace-nowrap"
            >
              {syncingNow ? (
                <RefreshCw className="w-4 h-4 text-[#15693E] animate-spin" />
              ) : isOnline ? (
                <Cloud className="w-4 h-4 text-[#15693E]" />
              ) : (
                <CloudOff className="w-4 h-4 text-[#B45309]" />
              )}
              <span className="tabular-nums">
                {syncInfo.pendingCount > 0
                  ? `${formatNumber(syncInfo.pendingCount)} معلق`
                  : 'محفوظ'}
              </span>
            </button>
          </div>
        </header>

        {syncBannerMsg && (
          <div className="bg-[#F0F7F3] border-b border-[#CBE4D4] px-4 py-2 text-xs font-bold text-[#15693E] text-center">
            {syncBannerMsg}
          </div>
        )}

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
          {!ready ? (
            <div className="h-48 rounded-2xl bg-white border border-[#E2E6DF] animate-pulse" />
          ) : selectedAnimalId ? (
            <AnimalProfileScreen
              animalId={selectedAnimalId}
              refreshTick={refreshTick}
              onBack={() => setSelectedAnimalId(null)}
              onOpenAnimal={openAnimal}
              onDataChanged={triggerRefresh}
              onSavedWithUndo={handleSavedWithUndo}
            />
          ) : activeTab === 'today' ? (
            <TodayRequiredScreen
              refreshTick={refreshTick}
              onOpenDailyCheck={openDailyCheck}
              onOpenAnimal={openAnimal}
              onOpenFeed={() => navigateTo('feed')}
              onOpenBreeding={() => navigateTo('breeding')}
              onDataChanged={triggerRefresh}
              onSavedWithUndo={handleSavedWithUndo}
            />
          ) : activeTab === 'barns' ? (
            <BarnsScreen
              selectedBarnId={selectedBarnId}
              refreshTick={refreshTick}
              onSelectBarn={setSelectedBarnId}
              onOpenAnimal={openAnimal}
              onOpenDailyCheck={openDailyCheck}
              onDataChanged={triggerRefresh}
              onSavedWithUndo={handleSavedWithUndo}
            />
          ) : activeTab === 'daily_check' ? (
            <DailyCheckScreen
              preselectedBarnId={dailyCheckBarnId}
              refreshTick={refreshTick}
              onDataChanged={triggerRefresh}
              onSavedWithUndo={handleSavedWithUndo}
              onOpenAnimal={openAnimal}
            />
          ) : activeTab === 'feed' ? (
            <FeedScreen refreshTick={refreshTick} onDataChanged={triggerRefresh} />
          ) : activeTab === 'breeding' ? (
            <BreedingScreen
              refreshTick={refreshTick}
              onOpenAnimal={openAnimal}
              onDataChanged={triggerRefresh}
            />
          ) : (
            <SettingsScreen
              isOnline={isOnline}
              refreshTick={refreshTick}
              onManualSync={handleManualSync}
              onResetDemo={handleResetDemo}
              onDataChanged={triggerRefresh}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed 4-Tab Bottom Bar ONLY: اليوم | الرؤوس | تسجيل (+) | المزيد */}
      <nav
        aria-label="الشريط الرئيسي"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-white/95 backdrop-blur-sm border-t border-[#E2E6DF] grid grid-cols-4 items-center px-1"
      >
        <button
          type="button"
          onClick={() => navigateTo('today')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-xs font-bold ${
            !selectedAnimalId && activeTab === 'today' ? 'text-[#15693E]' : 'text-[#526056]'
          }`}
        >
          <CheckSquare className="w-5 h-5" />
          <span>اليوم</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('barns')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-xs font-bold ${
            !selectedAnimalId && activeTab === 'barns' ? 'text-[#15693E]' : 'text-[#526056]'
          }`}
        >
          <Warehouse className="w-5 h-5" />
          <span>الرؤوس</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMoreMenuOpen(false);
            setQuickAddOpen(true);
          }}
          className="min-h-[48px] mx-1 rounded-2xl bg-[#15693E] text-white flex flex-col items-center justify-center gap-0.5 text-xs font-extrabold shadow-sm active:scale-[0.97]"
        >
          <Plus className="w-5 h-5" />
          <span>تسجيل</span>
        </button>

        <button
          type="button"
          onClick={() => setMoreMenuOpen((prev) => !prev)}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-xs font-bold ${
            isMoreActive || moreMenuOpen ? 'text-[#15693E]' : 'text-[#526056]'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>المزيد</span>
        </button>
      </nav>

      {/* Mobile "More" Drawer */}
      {moreMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-end bg-black/40"
          onClick={() => setMoreMenuOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-white border-t border-[#E2E6DF] p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#141C16]">أقسام المزرعة</h3>
              <button
                type="button"
                onClick={() => setMoreMenuOpen(false)}
                aria-label="إغلاق"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#526056]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {moreDrawerItems.map((item) => {
                const active = activeTab === item.key && !selectedAnimalId;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => navigateTo(item.key)}
                    className={`min-h-[72px] p-4 rounded-2xl border flex flex-col items-center justify-center gap-2 text-sm font-bold ${
                      active
                        ? 'bg-[#F0F7F3] text-[#15693E] border-[#15693E]'
                        : 'bg-[#F7F8F6] text-[#141C16] border-[#E2E6DF]'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <QuickRegisterSheet
        isOpen={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        onSaved={handleSavedWithUndo}
      />

      <UndoToast
        token={undoToken}
        busy={undoBusy}
        onUndo={handleApplyUndo}
        onDismiss={() => setUndoToken(null)}
      />

      <GlobalSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectAnimal={openAnimal}
      />
    </div>
  );
}
