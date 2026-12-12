import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
// apps/** holds separate standalone projects (e.g. apps/marai-farm-app, a Vite PWA
// exported from Google AI Studio). They are not part of this Next.js app, are not
// in tsconfig's include, and are not built or deployed by Vercel here, so they are
// kept out of this app's lint run instead of being linted with Next's rules.
export default defineConfig([...nextVitals, globalIgnores(['.next/**', 'node_modules/**', 'apps/**'])]);
