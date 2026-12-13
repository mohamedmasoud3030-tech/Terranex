import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured =
  Boolean(supabaseUrl) &&
  Boolean(supabaseAnonKey) &&
  !supabaseUrl.includes('YOUR_PROJECT_REF') &&
  !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY');

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}

export async function getCurrentSession(): Promise<Session | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session ?? null;
}

export async function signInOwner(
  email: string,
  password: string,
): Promise<{ user: User | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { user: null, error: 'السحابة غير مفعلة بعد في إعدادات الموقع.' };
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) return { user: null, error: translateAuthError(error.message) };
  return { user: data.user, error: null };
}

export async function signUpOwner(
  email: string,
  password: string,
  ownerName: string,
): Promise<{ user: User | null; needsConfirmation: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      user: null,
      needsConfirmation: false,
      error: 'السحابة غير مفعلة بعد في إعدادات الموقع.',
    };
  }
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: { name: ownerName.trim() || 'المالك', role: 'owner' },
    },
  });
  if (error) {
    return { user: null, needsConfirmation: false, error: translateAuthError(error.message) };
  }
  const needsConfirmation = Boolean(data.user && !data.session);
  return { user: data.user, needsConfirmation, error: null };
}

export async function signOutOwner(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  await client.auth.signOut();
}

function translateAuthError(msg: string): string {
  const lower = msg.toLowerCase();
  if (lower.includes('invalid login credentials')) return 'البريد أو كلمة المرور غير صحيحة';
  if (lower.includes('already registered')) return 'هذا البريد مسجل بالفعل';
  if (lower.includes('password should be at least')) return 'كلمة المرور يجب أن تكون 6 أحرف على الأقل';
  if (lower.includes('email not confirmed')) return 'يرجى تأكيد البريد الإلكتروني أولاً';
  return msg;
}
