import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Baby,
  CalendarCheck,
  CheckCircle2,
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
  Moon,
  Sun,
  Wallet,
  Warehouse,
  WifiOff,
} from 'lucide-react';
import { BottomSheetModal } from './components/BottomSheetModal';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { NoteSheet } from './components/NoteSheet';
import { playConfirm, playTick, warmUpAudio } from './utils/sounds';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QuickRegisterSheet } from './components/QuickRegisterSheet';
import { UndoToast } from './components/UndoToast';
import { farmRepo, type SyncStatusInfo, type UndoToken } from './data/repository';
import type { AnimalFilter } from './domain/types';
import { ModalHistoryProvider, useModalHistoryContext } from './hooks/useModalHistory';
import { useLandingBookings } from './hooks/useLandingBookings';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { getSupabaseClient } from './lib/supabase';
import { AnimalProfileScreen } from './screens/AnimalProfileScreen';
import { BookingsScreen } from './screens/BookingsScreen';
import { BarnsScreen } from './screens/BarnsScreen';
import { BreedingScreen } from './screens/BreedingScreen';
import { DailyCheckScreen } from './screens/DailyCheckScreen';
import { FeedScreen } from './screens/FeedScreen';
import { FinancialsScreen } from './screens/FinancialsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { TodayRequiredScreen } from './screens/TodayRequiredScreen';
import { formatNumber } from './utils/formatters';


/**
 * Publishes the visual viewport height and on-screen keyboard offset as CSS
 * variables so every modal/sheet in the app can shrink above the iOS keyboard.
 */
function useKeyboardViewportVars() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const root = document.documentElement;
    const vv = window.visualViewport;

    const update = () => {
      const height = vv ? vv.height : window.innerHeight;
      const offset = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      const keyboardOpen = offset > 90;
      root.style.setProperty('--app-vv-height', `${Math.round(height)}px`);
      root.style.setProperty('--app-kb-offset', keyboardOpen ? `${Math.round(offset)}px` : '0px');
      root.classList.toggle('kb-open', keyboardOpen);
      // iOS Safari scrolls the layout viewport when the keyboard opens; pin it back.
      if (window.scrollY !== 0) window.scrollTo(0, 0);
    };

    update();
    if (vv) {
      vv.addEventListener('resize', update);
      vv.addEventListener('scroll', update);
    }
    window.addEventListener('orientationchange', update);
    return () => {
      if (vv) {
        vv.removeEventListener('resize', update);
        vv.removeEventListener('scroll', update);
      }
      window.removeEventListener('orientationchange', update);
      root.classList.remove('kb-open');
    };
  }, []);
}

type TabKey =
  | 'today'
  | 'barns'
  | 'daily_check'
  | 'feed'
  | 'breeding'
  | 'bookings'
  | 'financials'
  | 'settings';

interface PageViewState {
  activeTab: TabKey;
  selectedBarnId: string | null;
  barnsOverviewTab: 'barns' | 'isolations' | 'vaccinations';
  selectedAnimalId: string | null;
  dailyCheckBarnId: string | null;
  barnsFilter: AnimalFilter;
}

const INITIAL_VIEW: PageViewState = {
  activeTab: 'today',
  selectedBarnId: null,
  barnsOverviewTab: 'barns',
  selectedAnimalId: null,
  dailyCheckBarnId: null,
  barnsFilter: 'all',
};

function getScrollKey(v: PageViewState): string {
  if (v.selectedAnimalId) return `animal:${v.selectedAnimalId}`;
  if (v.activeTab === 'barns' && v.selectedBarnId) return `barn:${v.selectedBarnId}`;
  if (v.activeTab === 'barns') return `tab:barns:${v.barnsOverviewTab}:${v.barnsFilter}`;
  if (v.activeTab === 'daily_check') return `tab:daily_check:${v.dailyCheckBarnId ?? ''}`;
  return `tab:${v.activeTab}`;
}

function viewsEqual(a: PageViewState, b: PageViewState): boolean {
  return (
    a.activeTab === b.activeTab &&
    a.selectedBarnId === b.selectedBarnId &&
    a.barnsOverviewTab === b.barnsOverviewTab &&
    a.selectedAnimalId === b.selectedAnimalId &&
    a.dailyCheckBarnId === b.dailyCheckBarnId &&
    a.barnsFilter === b.barnsFilter
  );
}

const AppShell: React.FC = () => {
  const isOnline = useOnlineStatus();
  const modalCtx = useModalHistoryContext();
  const hasOpenModal = modalCtx?.hasOpenModal ?? false;

  const [farmName, setFarmName] = useState('TerraNex');
  const [view, setView] = useState<PageViewState>(INITIAL_VIEW);
  const viewRef = useRef<PageViewState>(INITIAL_VIEW);
  viewRef.current = view;

  const [searchOpen, setSearchOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddAction, setQuickAddAction] = useState<
    'weight' | 'health' | 'birth' | 'purchase' | 'sale' | 'dead' | null
  >(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [savedFlash, setSavedFlash] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState(
    () => typeof window !== 'undefined' && window.localStorage.getItem(THEME_KEY) === 'dark',
  );
  const [undoToken, setUndoToken] = useState<UndoToken | null>(null);
  const [syncingNow, setSyncingNow] = useState(false);
  const [syncBannerMsg, setSyncBannerMsg] = useState<string | null>(null);
  const [syncInfo, setSyncInfo] = useState<SyncStatusInfo>({
    pendingCount: 0,
    lastSyncedAt: null,
    queueItems: [],
  });
  const [refreshTick, setRefreshTick] = useState(0);
  const {
    bookings,
    newCount: newBookingsCount,
    loading: bookingsLoading,
    error: bookingsError,
    busyId: bookingBusyId,
    reload: reloadBookings,
    setStatus: setBookingStatus,
  } = useLandingBookings(refreshTick);
  const [ready, setReady] = useState(false);

  const mainScrollRef = useRef<HTMLElement | null>(null);
  const contentWrapperRef = useRef<HTMLDivElement | null>(null);
  const scrollPositionsRef = useRef<Record<string, number>>({});

  const { activeTab, selectedBarnId, barnsOverviewTab, selectedAnimalId, dailyCheckBarnId } = view;
  const scrollKey = getScrollKey(view);

  // Establish root browser history state once on mount
  useEffect(() => {
    try {
      window.history.replaceState({ maraiLayer: 'page', view: INITIAL_VIEW }, '');
    } catch {
      // Ignore if history API is restricted
    }
  }, []);

  const commitView = useCallback((next: PageViewState, push = true) => {
    const current = viewRef.current;
    if (mainScrollRef.current) {
      scrollPositionsRef.current[getScrollKey(current)] = mainScrollRef.current.scrollTop;
    }
    if (viewsEqual(current, next)) return;

    viewRef.current = next;
    setView(next);

    if (push) {
      try {
        const st = window.history.state as { maraiLayer?: string } | null;
        if (st?.maraiLayer === 'modal') {
          window.history.replaceState({ maraiLayer: 'page', view: next }, '');
        } else {
          window.history.pushState({ maraiLayer: 'page', view: next }, '');
        }
      } catch {
        // Ignore if history API is restricted
      }
    }
  }, []);

  // Global Back button handling: close open modal FIRST, otherwise navigate back cleanly
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      if (modalCtx?.handlePopStateForModal()) {
        return;
      }
      const st = event.state as { maraiLayer?: string; view?: PageViewState } | null;
      const nextView = st?.maraiLayer === 'page' && st.view ? st.view : INITIAL_VIEW;
      if (mainScrollRef.current) {
        scrollPositionsRef.current[getScrollKey(viewRef.current)] = mainScrollRef.current.scrollTop;
      }
      viewRef.current = nextView;
      setView(nextView);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [modalCtx]);

  // Restore saved scroll position whenever returning to any section/view
  useLayoutEffect(() => {
    const mainEl = mainScrollRef.current;
    if (!mainEl) return;
    const targetY = scrollPositionsRef.current[scrollKey] ?? 0;

    if (targetY <= 0) {
      mainEl.scrollTop = 0;
      return;
    }

    let cancelled = false;
    const cancelUserScroll = () => {
      cancelled = true;
    };
    mainEl.addEventListener('pointerdown', cancelUserScroll, { once: true, passive: true });
    mainEl.addEventListener('wheel', cancelUserScroll, { once: true, passive: true });
    mainEl.addEventListener('touchstart', cancelUserScroll, { once: true, passive: true });

    const applyScroll = () => {
      if (cancelled || !mainScrollRef.current) return false;
      mainScrollRef.current.scrollTop = targetY;
      return (
        mainScrollRef.current.scrollHeight >= targetY + mainScrollRef.current.clientHeight - 2
      );
    };

    applyScroll();
    const rafId = window.requestAnimationFrame(() => applyScroll());

    let observer: ResizeObserver | null = null;
    const contentEl = contentWrapperRef.current;
    if (contentEl && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        if (applyScroll()) {
          observer?.disconnect();
        }
      });
      observer.observe(contentEl);
    }

    const timeoutId = window.setTimeout(() => {
      observer?.disconnect();
    }, 600);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      observer?.disconnect();
      mainEl.removeEventListener('pointerdown', cancelUserScroll);
      mainEl.removeEventListener('wheel', cancelUserScroll);
      mainEl.removeEventListener('touchstart', cancelUserScroll);
    };
  }, [scrollKey, ready]);

  const handleMainScroll = () => {
    if (mainScrollRef.current) {
      scrollPositionsRef.current[scrollKey] = mainScrollRef.current.scrollTop;
    }
  };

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

  // Keep Supabase work outside the auth callback lock. After a local save,
  // flush the offline queue without asking the owner to press Sync.
  useEffect(() => {
    if (!ready || !isOnline || !getSupabaseClient()) return;
    const timeout = window.setTimeout(async () => {
      try {
        const status = await farmRepo.getSyncStatus();
        if (!status.pendingCount) return;
        const result = await farmRepo.runManualSync(true);
        setSyncInfo(await farmRepo.getSyncStatus());
        if (result.pulled || result.synced) triggerRefresh();
      } catch (err) {
        setSyncBannerMsg(err instanceof Error ? err.message : 'تعذر الحفظ السحابي حالياً');
      }
    }, 400);
    return () => window.clearTimeout(timeout);
  }, [ready, isOnline, refreshTick, triggerRefresh]);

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
    await farmRepo.resetAllData();
    scrollPositionsRef.current = {};
    setUndoToken(null);
    commitView(INITIAL_VIEW);
    triggerRefresh();
  };

  const navigateTo = (tab: TabKey) => {
    setMoreMenuOpen(false);
    commitView({
      activeTab: tab,
      selectedBarnId: null,
      barnsOverviewTab: 'barns',
      selectedAnimalId: null,
      dailyCheckBarnId: null,
      barnsFilter: 'all',
    });
  };

  const openVaccinations = () => {
    setMoreMenuOpen(false);
    commitView({
      activeTab: 'barns',
      selectedBarnId: null,
      barnsOverviewTab: 'vaccinations',
      selectedAnimalId: null,
      dailyCheckBarnId: null,
      barnsFilter: 'all',
    });
  };

  const openAnimal = (animalId: string) => {
    setMoreMenuOpen(false);
    commitView({
      ...viewRef.current,
      selectedAnimalId: animalId,
    });
  };

  const openDailyCheck = (barnId?: string) => {
    setMoreMenuOpen(false);
    commitView({
      ...viewRef.current,
      activeTab: 'daily_check',
      selectedAnimalId: null,
      dailyCheckBarnId: barnId ?? null,
    });
  };

  const openAnimalFilter = (filter: AnimalFilter) => {
    commitView({
      ...viewRef.current,
      activeTab: 'barns',
      selectedAnimalId: null,
      selectedBarnId: null,
      barnsFilter: filter,
    });
  };

  const handleSelectBarn = (barnId: string | null) => {
    commitView({
      ...viewRef.current,
      activeTab: 'barns',
      selectedAnimalId: null,
      selectedBarnId: barnId,
    });
  };

  // الثيم النهاري/الليلي: بيتحفظ وبيتطبق على الصفحة كلها، وبيتغير من الإعدادات كمان.
  useEffect(() => {
    const apply = (dark: boolean) => {
      setDarkMode(dark);
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      window.localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
    };
    apply(window.localStorage.getItem(THEME_KEY) === 'dark');
    const onTheme = (event: Event) => {
      const detail = (event as CustomEvent<{ dark?: boolean }>).detail;
      if (typeof detail?.dark === 'boolean') apply(detail.dark);
    };
    window.addEventListener('terranex:theme', onTheme as EventListener);
    return () => window.removeEventListener('terranex:theme', onTheme as EventListener);
  }, []);

  // شريط تأكيد أخضر بعد أي حفظ ناجح، بيختفي لوحده.
  useEffect(() => {
    let timer: number | null = null;
    const onSaved = () => {
      setSavedFlash('تم الحفظ');
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => setSavedFlash(null), 1600);
    };
    window.addEventListener('terranex:saved', onSaved as EventListener);
    return () => {
      window.removeEventListener('terranex:saved', onSaved as EventListener);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);

  // الأصوات: تكة خفيفة على أي ضغطة، وتأكيد على أزرار الحفظ.
  useEffect(() => {
    const onPointerDown = () => warmUpAudio();
    document.addEventListener('pointerdown', onPointerDown, { once: true, capture: true });
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const el = target?.closest('button, [role="button"]') as HTMLElement | null;
      if (!el) return;
      const label = (el.textContent ?? '').trim();
      if (/حفظ|تأكيد|تسجيل|احفظ/.test(label)) playConfirm();
      else playTick();
    };
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', onClick, true);
    };
  }, []);

  const desktopNavItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'today', label: 'اليوم', icon: <CheckSquare className="w-5 h-5" /> },
    { key: 'barns', label: 'الرؤوس', icon: <Warehouse className="w-5 h-5" /> },
    { key: 'daily_check', label: 'الجولة اليومية', icon: <ClipboardCheck className="w-5 h-5" /> },
    { key: 'feed', label: 'العلف', icon: <Package className="w-5 h-5" /> },
    { key: 'breeding', label: 'الولادات', icon: <Baby className="w-5 h-5" /> },
    { key: 'bookings', label: 'الحجوزات', icon: <CalendarCheck className="w-5 h-5" /> },
    { key: 'financials', label: 'الحسابات والمصروفات', icon: <Wallet className="w-5 h-5" /> },
    { key: 'settings', label: 'الإعدادات والحساب', icon: <Settings className="w-5 h-5" /> },
  ];

  const moreDrawerItems: Array<{
    key: TabKey;
    label: string;
    icon: React.ReactNode;
    color: string;
    tint: string;
    darkTint: string;
    darkColor: string;
  }> = [
    {
      key: 'feed',
      label: 'مخزون العلف',
      icon: <Package className="w-6 h-6" />,
      color: '#B45309',
      tint: '#FFF7ED',
      darkTint: '#2a2013',
      darkColor: '#fbbf7a',
    },
    {
      key: 'breeding',
      label: 'الولادات والتربية',
      icon: <Baby className="w-6 h-6" />,
      color: '#8A6A2F',
      tint: '#FBF5E9',
      darkTint: '#262014',
      darkColor: '#e3c78a',
    },
    {
      key: 'bookings',
      label: 'الحجوزات',
      icon: <CalendarCheck className="w-6 h-6" />,
      color: '#0F766E',
      tint: '#EFFCF9',
      darkTint: '#122A26',
      darkColor: '#6fd3bd',
    },
    {
      key: 'financials',
      label: 'الحسابات والمصروفات',
      icon: <Wallet className="w-6 h-6" />,
      color: '#3F5A6B',
      tint: '#EEF3F6',
      darkTint: '#182430',
      darkColor: '#9ec3d6',
    },
    {
      key: 'settings',
      label: 'الحساب والإعدادات',
      icon: <Settings className="w-6 h-6" />,
      color: '#526056',
      tint: '#F4F6F4',
      darkTint: '#1b2620',
      darkColor: '#a3b2a7',
    },
  ];

  const isMoreActive =
    moreDrawerItems.some((item) => item.key === activeTab) && !selectedAnimalId;

  return (
    <div
      className="no-print fixed inset-x-0 top-0 bg-[#F7F8F6] text-[#141C16] flex flex-col md:flex-row overflow-hidden"
      style={{ height: 'var(--app-vv-height, 100dvh)' }}
    >
      {/* Desktop RTL Sidebar */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col bg-white border-l border-[#E2E6DF] h-full">
        <div className="px-5 py-5 border-b border-[#E2E6DF] space-y-3">
          <div>
            <div className="font-display text-xl font-extrabold text-[#15693E] flex items-baseline gap-1.5">
              <span dir="ltr">TerraNex</span>
              <span className="text-sm font-bold text-[#2F3A32]">تيرانكس</span>
            </div>
            <div className="text-sm text-[#2F3A32] mt-0.5 truncate">{farmName}</div>
          </div>
          <button
            type="button"
            onClick={() => setQuickAddOpen(true)}
            className="w-full min-h-[42px] px-4 rounded-2xl bg-[#15693E] text-white font-bold flex items-center justify-center gap-2 hover:bg-[#115532]"
          >
            <Plus className="w-5 h-5" />
            <span>تسجيل سريع</span>
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto overscroll-y-contain">
          {desktopNavItems.map((item) => {
            const active = !selectedAnimalId && activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigateTo(item.key)}
                className={`w-full min-h-[42px] px-4 py-2 rounded-xl flex items-center gap-3 text-sm font-bold transition-colors whitespace-nowrap ${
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

      {/* Main Viewport Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full overflow-hidden">
        {/* Fixed Top Bar with small Sync Indicator */}
        <header className="shrink-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#E2E6DF] pt-safe pl-safe pr-safe">
          <div className="h-14 md:h-16 px-3 sm:px-6 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                dir="ltr"
                className="md:hidden font-display text-lg font-extrabold text-[#15693E] whitespace-nowrap shrink-0"
              >
                TerraNex
              </span>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="min-h-[42px] px-3 sm:px-4 rounded-xl bg-[#F7F8F6] border border-[#E2E6DF] text-sm font-medium text-[#2F3A32] hover:text-[#141C16] flex items-center gap-2 whitespace-nowrap"
              >
                <Search className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">بحث برقم الأذن</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent('terranex:theme', { detail: { dark: !darkMode } }),
                  )
                }
                aria-pressed={darkMode}
                title={darkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center border border-[#E2E6DF] bg-white text-[#526056]"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              {!isOnline && (
                <span
                  title="تعمل الآن بدون إنترنت"
                  className="flex items-center gap-1 text-xs font-bold text-[#C2410C] px-2 py-1 rounded-lg bg-[#FFF7ED]"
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
                className="min-h-[40px] px-2.5 rounded-xl text-xs font-bold text-[#2F3A32] hover:bg-[#F7F8F6] flex items-center gap-1.5 whitespace-nowrap"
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
          </div>
        </header>

        {syncBannerMsg && (
          <div className="shrink-0 bg-[#F0F7F3] border-b border-[#CBE4D4] px-4 py-2 text-xs font-bold text-[#15693E] text-center">
            {syncBannerMsg}
          </div>
        )}

        {/* Scrollable Content Region ONLY */}
        <main
          ref={mainScrollRef}
          onScroll={handleMainScroll}
          className={`flex-1 min-h-0 overflow-x-hidden overscroll-y-contain pl-safe pr-safe ${
            hasOpenModal ? 'overflow-hidden' : 'overflow-y-auto'
          }`}
        >
          <div
            ref={contentWrapperRef}
            key={scrollKey}
            className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7 animate-page-enter"
          >
            {!ready ? (
              <div className="h-48 rounded-2xl bg-white border border-[#E2E6DF] animate-pulse" />
            ) : selectedAnimalId ? (
              <AnimalProfileScreen
                animalId={selectedAnimalId}
                refreshTick={refreshTick}
                onBack={() =>
                  commitView({
                    ...viewRef.current,
                    selectedAnimalId: null,
                  })
                }
                onOpenAnimal={openAnimal}
                onDataChanged={triggerRefresh}
                onSavedWithUndo={handleSavedWithUndo}
              />
            ) : activeTab === 'today' ? (
              <TodayRequiredScreen
                refreshTick={refreshTick}
                onOpenDailyCheck={openDailyCheck}
                onOpenVaccinations={openVaccinations}
                onOpenAnimal={openAnimal}
                onOpenFeed={() => navigateTo('feed')}
                onOpenBreeding={() => navigateTo('breeding')}
                onOpenBarns={() => navigateTo('barns')}
                onDataChanged={triggerRefresh}
                onSavedWithUndo={handleSavedWithUndo}
                onOpenBarn={(barnId) => handleSelectBarn(barnId)}
                onOpenAnimalFilter={openAnimalFilter}
                onOpenQuickRegister={() => {
                  setQuickAddAction(null);
                  setQuickAddOpen(true);
                }}
              />
            ) : activeTab === 'barns' ? (
              <BarnsScreen
                selectedBarnId={selectedBarnId}
                animalFilter={view.barnsFilter}
                onChangeAnimalFilter={openAnimalFilter}
                initialOverviewTab={barnsOverviewTab}
                refreshTick={refreshTick}
                onSelectBarn={handleSelectBarn}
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
            ) : activeTab === 'bookings' ? (
              <BookingsScreen
                bookings={bookings}
                newCount={newBookingsCount}
                loading={bookingsLoading}
                error={bookingsError}
                busyId={bookingBusyId}
                onSetStatus={setBookingStatus}
                onReload={reloadBookings}
              />
            ) : activeTab === 'financials' ? (
              <FinancialsScreen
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
          </div>
        </main>

        {/* Fixed Mobile 4-Tab Bottom Bar ONLY: اليوم | الرؤوس | تسجيل (+) | المزيد */}
        <nav
          aria-label="الشريط الرئيسي"
          className="md:hidden shrink-0 z-40 bg-white/95 backdrop-blur-sm border-t border-[#E2E6DF] pb-safe pl-safe pr-safe"
        >
          <div className="h-16 grid grid-cols-4 items-center px-1">
            <button
              type="button"
              onClick={() => navigateTo('today')}
              className="min-h-[42px] flex flex-col items-center justify-center gap-0.5 text-xs text-[#15693E]"
              style={{
                opacity: !selectedAnimalId && activeTab === 'today' ? 1 : 0.6,
                fontWeight: !selectedAnimalId && activeTab === 'today' ? 800 : 600,
              }}
            >
              <CheckSquare className="w-5 h-5" />
              <span>الرئيسية</span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('barns')}
              className="min-h-[42px] flex flex-col items-center justify-center gap-0.5 text-xs text-[#3F5A6B]"
              style={{
                opacity: !selectedAnimalId && activeTab === 'barns' ? 1 : 0.6,
                fontWeight: !selectedAnimalId && activeTab === 'barns' ? 800 : 600,
              }}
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
              className="min-h-[42px] mx-1 rounded-2xl text-white flex flex-col items-center justify-center gap-0.5 text-xs font-extrabold shadow-sm active:scale-[0.97]"
              style={{ background: '#1C7A4A' }}
            >
              <Plus className="w-5 h-5" />
              <span>تسجيل</span>
            </button>

            <button
              type="button"
              onClick={() => setMoreMenuOpen((prev) => !prev)}
              className="min-h-[42px] flex flex-col items-center justify-center gap-0.5 text-xs text-[#526056]"
              style={{
                opacity: isMoreActive || moreMenuOpen ? 1 : 0.6,
                fontWeight: isMoreActive || moreMenuOpen ? 800 : 600,
              }}
            >
              <Menu className="w-5 h-5" />
              <span>المزيد</span>
            </button>
          </div>
        </nav>
      </div>

      {/* Unified Bottom Sheet: Mobile "More" Drawer */}
      <BottomSheetModal
        isOpen={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title="أقسام المزرعة"
      >
        <div className="grid grid-cols-2 gap-2.5">
          {moreDrawerItems.map((item, index) => {
            const active = activeTab === item.key && !selectedAnimalId;
            // آخر كارت لوحده بياخد عرض الصف عشان الشبكة تفضل متساوية.
            const gridCount = moreDrawerItems.length;
            const isLastOdd = index === moreDrawerItems.length - 1 && gridCount % 2 === 1;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigateTo(item.key)}
                className="min-h-[84px] p-3 rounded-2xl border-2 flex flex-col items-center justify-center gap-2 text-sm font-bold"
                style={{
                  borderColor: darkMode ? item.darkColor : item.color,
                  background: darkMode ? item.darkTint : active ? item.tint : '#FFFFFF',
                  color: darkMode ? '#e8efe9' : active ? item.color : '#141C16',
                  gridColumn: isLastOdd ? 'span 2' : undefined,
                }}
              >
                <span style={{ color: darkMode ? item.darkColor : item.color }}>{item.icon}</span>
                <span className="flex items-center gap-1.5">
                  {item.label}
                  {item.key === 'bookings' && newBookingsCount > 0 && (
                    <span className="min-w-[20px] h-5 px-1 rounded-full bg-[#C2410C] text-white text-[11px] font-extrabold flex items-center justify-center">
                      {newBookingsCount}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <div className="pt-2">
          <PWAInstallButton variant="full" />
        </div>
      </BottomSheetModal>

      <QuickRegisterSheet
        isOpen={quickAddOpen}
        initialAction={quickAddAction}
        onClose={() => {
          setQuickAddOpen(false);
          setQuickAddAction(null);
        }}
        onSaved={handleSavedWithUndo}
        onOpenNote={() => {
          setQuickAddOpen(false);
          setNoteOpen(true);
        }}
          onOpenFinancials={() => {
            setQuickAddOpen(false);
            navigateTo('financials');
          }}
      />

      <UndoToast token={undoToken} onDismiss={() => setUndoToken(null)} />

      {savedFlash ? (
        <div className="pointer-events-none fixed inset-x-3 bottom-24 z-[60] flex justify-center">
          <div className="rounded-2xl bg-[#15693E] text-white px-5 py-2.5 text-sm font-extrabold shadow-lg flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{savedFlash}</span>
          </div>
        </div>
      ) : null}

      <NoteSheet isOpen={noteOpen} onClose={() => setNoteOpen(false)} onSaved={triggerRefresh} />

      <GlobalSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectAnimal={openAnimal}
      />
    </div>
  );
};

const THEME_KEY = 'terranex_theme';

export default function App() {
  useKeyboardViewportVars();
  return (
    <ModalHistoryProvider>
      <AppShell />
      <div id="print-report-portal" className="hidden print-only-root" />
    </ModalHistoryProvider>
  );
}
