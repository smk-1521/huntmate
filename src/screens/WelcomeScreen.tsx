import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../account';
import { PRIVACY_URL } from '../components/AccountCard';
import { Logo, QuietBars, type Bar } from '../components/Bars';
import { errorText } from '../components/format';
import { type IconName, s } from '../components/ui';
import { parseBackup } from '../data/backup';
import { useStore } from '../store';
import { color, font, radius, space, TOUCH } from '../theme';

const APK = 'https://github.com/smk-1521/huntmate/releases/latest/download/HuntMate.apk';
const SKILLS = ['React', 'React Native', 'Flutter', 'JavaScript', 'TypeScript', 'Node.js', 'PHP', 'Laravel', 'Java', 'Python', 'SQL', 'AWS', 'Figma', 'Excel', 'Testing'];
const EXAMPLE: Bar[] = [2, 3, 4, 6, 8, 11, 15, 21].map((days, i) => ({ id: String(i), label: 'Example', days, due: days >= 8 }));
const POINTS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'hourglass-outline', title: 'See who has gone quiet', text: 'HuntMate counts the days since each company last replied and tells you when to write.' },
  { icon: 'sparkles-outline', title: 'Ask anything', text: 'An AI assistant that knows your job list and can search the web. It never changes a job without your approval.' },
  { icon: 'lock-closed-outline', title: 'Your list stays with you', text: 'Jobs are saved on your device. Nothing goes to an AI until you ask it something.' },
];

const WITH_ACCOUNT: (typeof POINTS)[number] = { icon: 'sync-outline', title: 'The same list everywhere', text: 'Sign in to use the free AI, keep your jobs safe and see them on your phone and computer. Without an account they stay on this device.' };

function DarkButton({ label, onPress, solid, testID }: { label: string; onPress: () => void; solid?: boolean; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [w.button, solid && { backgroundColor: color.due, borderColor: color.due }, pressed && { opacity: 0.8 }]}>
      <Text style={[s.buttonText, { color: solid ? color.ink : color.onDark }]}>{label}</Text>
    </Pressable>
  );
}

export function WelcomeScreen() {
  const { profile, applications, setProfile, loadSample, importData, finishWelcome } = useStore();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [step, setStep] = useState<'intro' | 'setup' | 'restore'>('intro');
  const [name, setName] = useState(profile.name);
  const [skills, setSkills] = useState<string[]>(profile.skills);
  const [backup, setBackup] = useState('');
  const [error, setError] = useState('');
  const wide = width >= 900;

  // After a login, someone with a saved list goes straight in. Someone new gets the short setup.
  const { user, checked } = account;
  useEffect(() => {
    if (!user || !checked) return;
    if (applications.length || profile.name) finishWelcome();
    else {
      setName((n) => n || user.name.slice(0, 120));
      setStep('setup');
    }
    // Runs once per login. Typing a name must not close the setup page.
  }, [user?.id, checked]);

  const finish = () => {
    setProfile({ name: name.trim(), skills });
    finishWelcome();
  };
  const restore = () => {
    try {
      importData(parseBackup(backup));
      finishWelcome();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const hero = (
    <View style={wide ? { flex: 1, justifyContent: 'center' } : null}>
      <View style={w.brand}>
        <Logo size={26} light />
        <Text style={w.brandText}>HuntMate</Text>
      </View>
      <View style={{ marginTop: wide ? 72 : 40, maxWidth: 460 }}>
        <QuietBars bars={EXAMPLE} height={wide ? 220 : Math.min(170, height * 0.2)} />
      </View>
      <Text style={[w.title, wide && { fontSize: 64, lineHeight: 66 }]} accessibilityRole="header">
        Know who has gone quiet
      </Text>
      <Text style={[w.lead, { maxWidth: 480 }]}>You applied. They stopped replying. HuntMate shows who to write to today, and helps you write it.</Text>
    </View>
  );

  const intro = (
    <View style={{ gap: space.m, marginTop: wide ? 0 : space.xl }}>
      {account.googleReady ? (
        <>
          <Pressable testID="welcome-google" accessibilityRole="button" accessibilityLabel="Continue with Google" disabled={account.busy} onPress={() => void account.signIn()} style={({ pressed }) => [w.button, w.google, (pressed || account.busy) && { opacity: 0.8 }]}>
            <Ionicons name="logo-google" size={20} color={color.ink} />
            <Text style={s.buttonText}>Continue with Google</Text>
          </Pressable>
          {account.error ? <Text style={[s.error, w.error]}>{account.error}</Text> : null}
          <DarkButton label="Use it without an account" testID="welcome-start" onPress={() => setStep('setup')} />
        </>
      ) : (
        <DarkButton label="Get started" solid testID="welcome-start" onPress={() => setStep('setup')} />
      )}
      <DarkButton
        label="Look around with sample jobs"
        testID="welcome-sample"
        onPress={() => {
          loadSample();
          finishWelcome();
        }}
      />
      <DarkButton label="I have a backup" testID="welcome-restore" onPress={() => setStep('restore')} />
      <View style={{ gap: space.l, marginTop: space.xl }}>
        {(account.googleReady ? [...POINTS.slice(0, 2), WITH_ACCOUNT] : POINTS).map((p) => (
          <View key={p.title} style={{ flexDirection: 'row', gap: space.l }}>
            <Ionicons name={p.icon} size={24} color={color.due} style={{ marginTop: 1 }} />
            <View style={{ flex: 1 }}>
              <Text style={[s.strong, { color: color.onDark }]}>{p.title}</Text>
              <Text style={[s.small, { color: color.onDarkMuted, fontSize: 15, lineHeight: 22 }]}>{p.text}</Text>
            </View>
          </View>
        ))}
      </View>
      {account.googleReady ? (
        <Text style={[w.link, { fontSize: 14 }]} accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_URL)}>
          How your data is used
        </Text>
      ) : null}
      {Platform.OS === 'web' ? (
        <Text style={[s.small, { color: color.onDarkMuted, marginTop: space.l }]}>
          On an Android phone?{' '}
          <Text style={w.link} accessibilityRole="link" onPress={() => void Linking.openURL(APK)}>
            Download the app
          </Text>
        </Text>
      ) : null}
    </View>
  );

  const back = (
    <Pressable accessibilityRole="button" onPress={() => setStep('intro')} style={{ minHeight: TOUCH, justifyContent: 'center', alignSelf: 'flex-start' }}>
      <Text style={w.link}>Back</Text>
    </Pressable>
  );

  const setup = (
    <View style={{ gap: space.l }}>
      {user ? null : back}
      {account.syncError ? <Text style={[s.error, w.error]}>{account.syncError}</Text> : null}
      <Text style={[w.title, { marginTop: 0 }]} accessibilityRole="header">
        A little about you
      </Text>
      <View style={{ gap: space.s }}>
        <Text style={[s.label, { color: color.onDark }]}>Your name</Text>
        <Text style={[s.small, { color: color.onDarkMuted }]}>Used to sign your follow-up messages</Text>
        <TextInput testID="welcome-name" accessibilityLabel="Your name" value={name} onChangeText={setName} maxLength={120} autoCapitalize="words" autoComplete="name" style={w.input} />
      </View>
      <View style={{ gap: space.s }}>
        <Text style={[s.label, { color: color.onDark }]}>Your skills</Text>
        <Text style={[s.small, { color: color.onDarkMuted }]}>Tap the ones you have. You can add others later in Match.</Text>
        <View style={[s.wrap, { marginTop: space.s }]}>
          {[...new Set([...skills, ...SKILLS])].map((k) => {
            const on = skills.includes(k);
            return (
              <Pressable
                key={k}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={k}
                onPress={() => setSkills(on ? skills.filter((x) => x !== k) : [...skills, k])}
                style={[w.skill, on && { backgroundColor: color.onDark, borderColor: color.onDark }]}
              >
                <Text style={[s.chipText, { color: on ? color.ink : color.onDark }]}>{k}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <DarkButton label={name.trim() || skills.length ? 'Continue' : 'Skip for now'} solid testID="welcome-continue" onPress={finish} />
    </View>
  );

  const restoreStep = (
    <View style={{ gap: space.l }}>
      {back}
      <Text style={[w.title, { marginTop: 0 }]} accessibilityRole="header">
        Restore your jobs
      </Text>
      <Text style={[w.lead, { marginTop: 0 }]}>In the old app, open Settings and tap Copy backup. Then paste it here.</Text>
      <TextInput testID="welcome-backup" accessibilityLabel="Backup text" value={backup} onChangeText={setBackup} multiline autoCapitalize="none" autoCorrect={false} style={[w.input, { height: 180, textAlignVertical: 'top' }]} />
      {error ? <Text style={[s.error, w.error]}>{error}</Text> : null}
      <DarkButton label="Restore" solid testID="welcome-restore-go" onPress={restore} />
    </View>
  );

  const opening = (
    <View style={{ gap: space.l, alignItems: 'center', paddingVertical: space.xxl }}>
      <ActivityIndicator color={color.due} size="large" />
      <Text style={[s.body, { color: color.onDark }]}>Opening your list</Text>
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.ink }} behavior="padding" enabled={Platform.OS !== 'web'}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[w.page, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xxl }, wide && w.wide]}>
        {step === 'intro' || wide ? hero : null}
        <View style={wide ? { width: 400, justifyContent: 'center' } : null}>{user && !checked ? opening : step === 'intro' ? intro : step === 'setup' ? setup : restoreStep}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const w = StyleSheet.create({
  page: { flexGrow: 1, width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: space.xl },
  wide: { maxWidth: 1120, flexDirection: 'row', gap: 96 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  brandText: { fontFamily: font.display, fontSize: 22, lineHeight: 28, color: color.onDark },
  title: { fontFamily: font.display, fontSize: 40, lineHeight: 43, letterSpacing: -0.8, color: color.onDark, marginTop: space.xl },
  lead: { fontFamily: font.regular, fontSize: 18, lineHeight: 27, color: color.onDarkMuted, marginTop: space.m },
  button: { minHeight: 54, borderRadius: radius.m, borderWidth: 1.5, borderColor: color.darkLine, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.l },
  google: { flexDirection: 'row', gap: space.m, backgroundColor: color.surface, borderColor: color.surface },
  error: { color: '#FFB4AB' },
  link: { fontFamily: font.semi, fontSize: 16, color: color.onDark, textDecorationLine: 'underline' },
  input: { fontFamily: font.regular, fontSize: 17, color: color.onDark, backgroundColor: '#1B3E37', borderWidth: 1.5, borderColor: color.darkLine, borderRadius: radius.m, minHeight: 54, paddingHorizontal: space.l, paddingVertical: space.m },
  skill: { minHeight: 44, paddingHorizontal: space.l, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1.5, borderColor: color.darkLine },
});
