import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    // التطبيق المثبت على الشاشة الرئيسية بيكاش النسخة القديمة؛ بنسأل عن تحديث
    // كل دقيقة وعند رجوع الصفحة للواجهة عشان آخر نشر يظهر من غير ما المستخدم يعمل حاجة.
    const checkForUpdate = () => {
      if (document.visibilityState !== 'visible') return;
      registration.update().catch(() => {});
    };
    window.setInterval(checkForUpdate, 60_000);
    document.addEventListener('visibilitychange', checkForUpdate);
    window.addEventListener('focus', checkForUpdate);
  },
});

createRoot(document.getElementById('root')!).render(<App />);
