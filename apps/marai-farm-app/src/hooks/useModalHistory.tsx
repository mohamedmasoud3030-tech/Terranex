import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

interface ModalEntry {
  id: string;
  close: () => void;
}

interface ModalContextValue {
  hasOpenModal: boolean;
  pushModal: (id: string, close: () => void) => void;
  removeModal: (id: string) => void;
  handlePopStateForModal: () => boolean;
}

const ModalHistoryContext = createContext<ModalContextValue | null>(null);

export const ModalHistoryProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const stackRef = useRef<ModalEntry[]>([]);
  const closingFromPopRef = useRef<Set<string>>(new Set());
  const ignoreNextPopCountRef = useRef(0);
  const [openCount, setOpenCount] = useState(0);

  const pushModal = useCallback((id: string, close: () => void) => {
    const existingIdx = stackRef.current.findIndex((m) => m.id === id);
    if (existingIdx !== -1) {
      stackRef.current[existingIdx].close = close;
      return;
    }
    const wasEmpty = stackRef.current.length === 0;
    stackRef.current.push({ id, close });
    setOpenCount(stackRef.current.length);
    try {
      const st = window.history.state as { maraiLayer?: string } | null;
      if (wasEmpty && st?.maraiLayer === 'modal') {
        // Switched directly from an outgoing modal to a new one in the same commit
        window.history.replaceState({ maraiLayer: 'modal', modalId: id }, '');
      } else {
        window.history.pushState({ maraiLayer: 'modal', modalId: id }, '');
      }
    } catch {
      // Ignore if history API is restricted
    }
  }, []);

  const removeModal = useCallback((id: string) => {
    const idx = stackRef.current.findIndex((m) => m.id === id);
    if (idx === -1) return;
    stackRef.current.splice(idx, 1);
    setOpenCount(stackRef.current.length);

    if (closingFromPopRef.current.has(id)) {
      closingFromPopRef.current.delete(id);
      return;
    }

    // Modal closed via X / backdrop / submit — pop its synthetic entry after same-tick replacements settle
    queueMicrotask(() => {
      const st = window.history.state as { maraiLayer?: string; modalId?: string } | null;
      if (st?.maraiLayer === 'modal' && st?.modalId === id) {
        ignoreNextPopCountRef.current += 1;
        window.history.back();
      }
    });
  }, []);

  const handlePopStateForModal = useCallback((): boolean => {
    if (ignoreNextPopCountRef.current > 0) {
      ignoreNextPopCountRef.current -= 1;
      return true;
    }
    const top = stackRef.current[stackRef.current.length - 1];
    if (!top) return false;
    closingFromPopRef.current.add(top.id);
    top.close();
    return true;
  }, []);

  return (
    <ModalHistoryContext.Provider
      value={{
        hasOpenModal: openCount > 0,
        pushModal,
        removeModal,
        handlePopStateForModal,
      }}
    >
      {children}
    </ModalHistoryContext.Provider>
  );
};

export function useModalHistoryContext() {
  return useContext(ModalHistoryContext);
}

/**
 * Registers a modal/sheet with the global Back-button LIFO stack and background scroll lock.
 */
export function useRegisterModal(isOpen: boolean, onClose: () => void) {
  const ctx = useModalHistoryContext();
  const id = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!ctx || !isOpen) return;
    ctx.pushModal(id, () => closeRef.current());
    return () => {
      ctx.removeModal(id);
    };
  }, [ctx, id, isOpen]);
}

/**
 * Tracks mobile visualViewport height and bottom keyboard offset so bottom sheets
 * shrink cleanly above the on-screen keyboard and never hide inputs or save buttons.
 */
export function useVisualViewport(active: boolean) {
  const [metrics, setMetrics] = useState<{
    maxHeight: number | null;
    keyboardOpen: boolean;
    bottomOffset: number;
    viewportHeight: number | null;
  }>({
    maxHeight: null,
    keyboardOpen: false,
    bottomOffset: 0,
    viewportHeight: null,
  });

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    const vv = window.visualViewport;
    if (!vv) return;

    const update = () => {
      const keyboardOffset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      const isKeyboard = keyboardOffset > 90;
      // iOS Safari scrolls the layout viewport up when the keyboard opens even with
      // body overflow hidden; pinning the scroll back to 0 keeps the fixed shell stable.
      if (window.scrollY !== 0) window.scrollTo(0, 0);
      setMetrics({
        maxHeight: Math.max(240, Math.floor(vv.height - 12)),
        keyboardOpen: isKeyboard,
        bottomOffset: isKeyboard ? Math.floor(keyboardOffset) : 0,
        viewportHeight: Math.floor(vv.height),
      });
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [active]);

  return metrics;
}
