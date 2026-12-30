import { useState } from 'react';
import { ActivityIndicator, Linking, Text, View } from 'react-native';
import { useAccount } from '../account';
import { color } from '../theme';
import { errorText } from './format';
import { Button, ConfirmButton, ErrorText, Section, s } from './ui';

export const PRIVACY_URL = 'https://huntmates.vercel.app/privacy.html';
const time = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function AccountCard() {
  const a = useAccount();
  const [stuck, setStuck] = useState(false);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState('');
  if (!a.user && !a.googleReady && !a.error) return null;

  const run = (job: () => Promise<unknown>) => async () => {
    setWorking(true);
    setProblem('');
    try {
      await job();
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setWorking(false);
    }
  };
  const signOut = (force: boolean) => run(async () => setStuck(!(await a.signOut(force))));

  return (
    <Section title="Account">
      <View style={s.card}>
        {a.user ? (
          <>
            <View>
              <Text style={s.strong}>{a.user.email}</Text>
              <Text style={s.small} testID="sync-status" accessibilityLiveRegion="polite">
                {a.syncing ? 'Saving to your account' : a.syncError ? 'Not saved to your account yet' : a.lastSync ? `Saved to your account at ${time(a.lastSync)}` : 'Checking your account'}
              </Text>
            </View>
            {a.syncing ? null : <ErrorText>{a.syncError}</ErrorText>}
            <Button label="Sync now" icon="sync-outline" testID="sync-now" disabled={a.syncing || working} onPress={() => void a.syncNow()} />
            {working ? (
              <ActivityIndicator color={color.ink} />
            ) : stuck ? (
              <>
                <ErrorText>Your newest changes could not be saved to your account, so you are still signed in.</ErrorText>
                <ConfirmButton label="Sign out anyway" question="Changes that are not in your account yet will be lost." confirmLabel="Sign out" onConfirm={signOut(true)} />
              </>
            ) : (
              <ConfirmButton label="Sign out" question="This removes your jobs and AI key from this device. Your jobs stay in your account." confirmLabel="Sign out" onConfirm={signOut(false)} />
            )}
            {working ? null : (
              <ConfirmButton label="Delete my account" question="This deletes your account and every job in it, on all your devices. It cannot be undone. Copy a backup first if you may need it." confirmLabel="Delete for ever" onConfirm={run(a.removeAccount)} />
            )}
            <ErrorText>{problem}</ErrorText>
          </>
        ) : (
          <>
            <Text style={s.small}>Sign in to keep your jobs safe if you lose this device, and to see the same list on your phone and computer.</Text>
            {a.googleReady ? <Button label="Continue with Google" icon="logo-google" kind="primary" testID="settings-google" disabled={a.busy} onPress={() => void a.signIn()} /> : null}
            <ErrorText>{a.error}</ErrorText>
          </>
        )}
        <Button label="How your data is used" kind="plain" onPress={() => void Linking.openURL(PRIVACY_URL)} />
      </View>
    </Section>
  );
}
