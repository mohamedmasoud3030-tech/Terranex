'use client';

import { useEffect } from 'react';

/** Registers the app's service worker so /farm opens with no network. */
export function FarmPwa() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }
  }, []);
  return null;
}
