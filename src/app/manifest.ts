import type { MetadataRoute } from 'next';

/**
 * The installable identity of the pilot app. Arabic first: the name, language
 * and direction are the ones the owner reads, and the start URL is the one
 * screen he opens the app for.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'تيرانكس — الاستثمار الحيواني والثروة الحيوانية',
    short_name: 'تيرانكس',
    description: 'متابعة الدفعة والرؤوس والفلوس.',
    start_url: '/pilot',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    lang: 'ar',
    dir: 'rtl',
    background_color: '#f5f8f6',
    theme_color: '#0e5c46',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
