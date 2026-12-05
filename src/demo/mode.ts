/**
 * Demo mode for the hosted preview.
 *
 * It turns on only when both hold:
 *   - the deployment is a Vercel *preview* (VERCEL_ENV=preview), never production;
 *   - the visitor opened the link with `?demo=1`, which the proxy turns into a
 *     cookie so the rest of the visit keeps the demo data.
 *
 * Anything else — production, a preview link without the parameter, a local
 * build — runs against the real database exactly as before.
 */
export const DEMO_COOKIE = 'terranex_demo';
export const DEMO_HEADER = 'x-terranex-demo';

export function isPreviewDeployment(env: string | undefined = process.env.VERCEL_ENV): boolean {
  return env === 'preview';
}

/** True when this deployment may serve demo mode at all. */
export function demoAllowedOnDeployment(env: string | undefined = process.env.VERCEL_ENV): boolean {
  return isPreviewDeployment(env);
}
