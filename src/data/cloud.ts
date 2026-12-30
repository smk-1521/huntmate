import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import * as ExpoCrypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { readUsage, type Usage } from '../agent/providers/shared';
import type { Remote, SyncPlan } from '../domain/sync';
import { applicationSchema, profileSchema, type Application } from '../domain/types';

// Both values are meant to be public. The row rules in supabase/setup.sql protect the data, not this key.
const URL_ = 'https://nxtnrpyndtnjqzqfayzx.supabase.co';
const KEY = 'sb_publishable_b7Gtz2DhHBgn0G2jdexqlg__tj8fm56';
const APP_REDIRECT = 'huntmate://auth';
const PAGE = 500;

const isWeb = Platform.OS === 'web';

if (!isWeb && !globalThis.crypto?.subtle) {
  // The phone's JavaScript engine has no crypto. Without this the login code would use weak random numbers.
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: {
      getRandomValues: ExpoCrypto.getRandomValues,
      randomUUID: ExpoCrypto.randomUUID,
      subtle: { digest: (_: string, data: BufferSource) => ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, data) },
    },
  });
}

/** Google or Supabase sends the person back with the reason in the address when a login fails. */
function readReturnError(): string {
  if (!isWeb || typeof window === 'undefined') return '';
  const q = new URLSearchParams(window.location.search || window.location.hash.slice(1));
  if (!q.get('error')) return '';
  window.history.replaceState(null, '', window.location.pathname);
  return q.get('error') === 'access_denied' ? 'You cancelled the Google sign-in.' : (q.get('error_description') ?? 'The sign-in did not finish. Try again.');
}
export const returnError = readReturnError();

export const supabase = createClient(URL_, KEY, {
  // Offline should be reported at once. The next edit or app opening tries again.
  db: { retry: false },
  auth: { storage: AsyncStorage, storageKey: 'huntmate.session', flowType: 'pkce', autoRefreshToken: true, persistSession: true, detectSessionInUrl: isWeb },
});

/** Asks the server, so the button appears by itself once Google sign-in is switched on. */
export async function googleSignInReady(): Promise<boolean> {
  const res = await fetch(`${URL_}/auth/v1/settings`, { headers: { apikey: KEY } });
  if (!res.ok) throw new Error(`Accounts are not available right now (${res.status})`);
  const body = (await res.json()) as { external?: { google?: boolean } };
  return !!body.external?.google;
}

/** On the web this leaves the page. On a phone it opens a browser tab and comes back. False means the person closed it. */
export async function signInWithGoogle(): Promise<boolean> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: isWeb ? window.location.origin : APP_REDIRECT, skipBrowserRedirect: !isWeb, queryParams: { prompt: 'select_account' } },
  });
  if (error) throw error;
  if (isWeb) return true;
  const result = await WebBrowser.openAuthSessionAsync(data.url!, APP_REDIRECT);
  if (result.type !== 'success') return false;
  const params = new URL(result.url).searchParams;
  const code = params.get('code');
  if (!code) {
    if (params.get('error') === 'access_denied') return false;
    throw new Error(params.get('error_description') ?? 'The sign-in did not finish. Try again.');
  }
  const session = await supabase.auth.exchangeCodeForSession(code);
  if (session.error) throw session.error;
  return true;
}

export async function pull(userId: string): Promise<Remote> {
  const applications: Application[] = [];
  const unreadable: string[] = [];
  // The server returns at most 1,000 rows at once. A cut-off list would look like deleted jobs, so read every page.
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from('jobs').select('id, data').eq('user_id', userId).order('id').range(from, from + PAGE - 1);
    if (error) throw error;
    for (const row of data) {
      const job = applicationSchema.safeParse(row.data);
      if (job.success && job.data.id === row.id) applications.push(job.data);
      else unreadable.push(row.id);
    }
    if (data.length < PAGE) break;
  }
  const { data, error } = await supabase.from('profiles').select('data').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return { applications, unreadable, profile: data ? (profileSchema.safeParse(data.data).data ?? null) : null };
}

export async function push(userId: string, plan: SyncPlan): Promise<void> {
  const updated_at = new Date().toISOString();
  for (let i = 0; i < plan.upserts.length; i += 100) {
    const rows = plan.upserts.slice(i, i + 100).map((job) => ({ user_id: userId, id: job.id, data: job, updated_at }));
    const { error } = await supabase.from('jobs').upsert(rows, { onConflict: 'user_id,id' });
    if (error) throw error;
  }
  for (let i = 0; i < plan.deletes.length; i += 50) {
    const { error } = await supabase.from('jobs').delete().eq('user_id', userId).in('id', plan.deletes.slice(i, i + 50));
    if (error) throw error;
  }
  if (plan.pushProfile) {
    const { error } = await supabase.from('profiles').upsert({ user_id: userId, data: plan.merged.profile, updated_at });
    if (error) throw error;
  }
}

// The web version asks its own address. The phone app always asks the live site.
export const AI_URL = isWeb && typeof window !== 'undefined' ? `${window.location.origin}/api/ai` : 'https://huntmates.vercel.app/api/ai';

/** Renews the login first when it is about to end. */
export const accessToken = async (): Promise<string> => (await supabase.auth.getSession()).data.session?.access_token ?? '';

/** Is the included AI switched on, and how many questions are left today? */
export async function askAiStatus(signedIn: boolean): Promise<{ ready: boolean; usage: Usage | null }> {
  const token = signedIn ? await accessToken() : '';
  const res = await fetch(AI_URL, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  const json = (await res.json()) as { ready?: boolean };
  return { ready: res.ok && json.ready === true, usage: readUsage(json) };
}

export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw error;
}
