/**
 * True when PostgREST refused the query because the view or table has no such
 * column yet. That happens between a deploy and the migration that adds the
 * column, so the reader can ask for less instead of failing the screen.
 */
export function isMissingColumn(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = String((error as { code?: string }).code ?? '');
  const message = String((error as { message?: string }).message ?? '');
  return code === '42703'
    || code === 'PGRST204'
    || /column .* does not exist|could not find the '[^']*' column/i.test(message);
}

/** Neutralize PostgREST/Supabase internals for operator-facing pages. */
export function operatorQueryError(error: unknown): Error {
  const code = typeof error === 'object' && error && 'code' in error
    ? String((error as { code?: string }).code)
    : '';
  if (code === 'PGRST116' || code === '42501' || /permission|rls|jwt/i.test(String(error))) {
    return new Error('تعذر قراءة بيانات هذا المشروع. تحقق من صلاحية العضوية ثم أعد المحاولة.');
  }
  return new Error('تعذر تحميل بيانات المشروع الآن. أعد المحاولة بعد لحظات.');
}

export function throwOperatorQuery(error: unknown): never {
  throw operatorQueryError(error);
}
