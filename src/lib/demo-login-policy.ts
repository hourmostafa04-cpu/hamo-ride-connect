/**
 * سياسة Demo Login (fail-closed). دوال خالصة بلا side effects باش تتختبر.
 * مقفول افتراضياً؛ ما كيتفعّلش إلا فبيئة تطوير مؤكدة + فلاغ صريح "true".
 * Production مقفول دائماً حتى لو الفلاغ مفعّل.
 */
export type ClientDemoEnv = {
  DEV?: unknown;
  PROD?: unknown;
  MODE?: unknown;
  VITE_DEMO_LOGIN?: unknown;
};
export type ServerDemoEnv = { NODE_ENV?: unknown; DEMO_LOGIN_ENABLED?: unknown };

export function isClientDemoEnabled(env: ClientDemoEnv | undefined | null): boolean {
  if (!env) return false;
  return (
    env.DEV === true &&
    env.PROD === false &&
    env.MODE === "development" &&
    env.VITE_DEMO_LOGIN === "true"
  );
}

export function isServerDemoEnabled(env: ServerDemoEnv | undefined | null): boolean {
  if (!env) return false;
  return env.NODE_ENV === "development" && env.DEMO_LOGIN_ENABLED === "true";
}
