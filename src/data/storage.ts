import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { appDataSchema, parseBackup, type AppData } from './backup';

const DATA_KEY = 'huntmate.data.v1';
const WELCOME_KEY = 'huntmate.welcomed';
const API_KEY = 'huntmate.anthropic_key';

/** Which account the list belongs to, and what both sides held after the last sync. */
export type SyncLink = { userId: string; base: AppData };
export type LoadResult = { ok: true; data: AppData | null; link: SyncLink | null } | { ok: false; error: string };

export async function loadData(): Promise<LoadResult> {
  try {
    const raw = await AsyncStorage.getItem(DATA_KEY);
    return { ok: true, data: raw ? parseBackup(raw) : null, link: raw ? readLink(JSON.parse(raw)) : null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

function readLink(saved: { link?: { userId?: unknown; base?: unknown } }): SyncLink | null {
  const base = appDataSchema.safeParse(saved.link?.base);
  return base.success && typeof saved.link?.userId === 'string' ? { userId: saved.link.userId, base: base.data } : null;
}

// Writes queue up, so an older save can never land after a newer one.
let queue: Promise<void> = Promise.resolve();
// The list and its sync link share one record, so they can never be saved out of step with each other.
export function saveData(data: AppData, link: SyncLink | null): Promise<void> {
  const json = JSON.stringify(link ? { ...data, link } : data);
  queue = queue.catch(() => undefined).then(() => AsyncStorage.setItem(DATA_KEY, json));
  return queue;
}

// Browsers have no secure store, so on web the key lives in memory only and is gone after a refresh.
let webKey = '';
export async function loadApiKey(): Promise<string> {
  return Platform.OS === 'web' ? webKey : ((await SecureStore.getItemAsync(API_KEY)) ?? '');
}
export async function saveApiKey(key: string): Promise<void> {
  if (Platform.OS === 'web') webKey = key;
  else if (key) await SecureStore.setItemAsync(API_KEY, key);
  else await SecureStore.deleteItemAsync(API_KEY);
}

export async function loadWelcomed(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(WELCOME_KEY)) === 'yes';
  } catch {
    return false;
  }
}
export async function saveWelcomed(done: boolean): Promise<void> {
  try {
    if (done) await AsyncStorage.setItem(WELCOME_KEY, 'yes');
    else await AsyncStorage.removeItem(WELCOME_KEY);
  } catch {
    // The worst case is seeing the welcome page once more.
  }
}
