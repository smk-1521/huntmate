import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const LOCK_KEY = 'huntmate.lock';

/** Browsers have no fingerprint prompt here, so the lock exists only in the phone app. */
export const LOCK_SUPPORTED = Platform.OS !== 'web';

export async function loadLockEnabled(): Promise<boolean> {
  if (!LOCK_SUPPORTED) return false;
  try {
    return (await SecureStore.getItemAsync(LOCK_KEY)) === 'on';
  } catch {
    // The setting could not be read. Ask for the fingerprint instead of showing the jobs.
    return true;
  }
}

export async function saveLockEnabled(on: boolean): Promise<void> {
  if (on) await SecureStore.setItemAsync(LOCK_KEY, 'on');
  else await SecureStore.deleteItemAsync(LOCK_KEY);
}

export type AuthResult = 'ok' | 'failed' | 'no-screen-lock';

/** The phone checks the fingerprint, face or PIN. The app only learns whether it passed. */
export async function authenticate(promptMessage: string): Promise<AuthResult> {
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  if (level === LocalAuthentication.SecurityLevel.NONE) return 'no-screen-lock';
  const result = await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel: 'Cancel' });
  return result.success ? 'ok' : 'failed';
}
