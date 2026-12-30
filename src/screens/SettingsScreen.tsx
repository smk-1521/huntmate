import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import { keyKind } from '../agent/providers/pick';
import { useAccount } from '../account';
import { AccountCard } from '../components/AccountCard';
import { errorText, plural } from '../components/format';
import { Button, ConfirmButton, ErrorText, Field, ScrollScreen, Section, s } from '../components/ui';
import { parseBackup } from '../data/backup';
import { LOCK_SUPPORTED } from '../data/lockStorage';
import { useLock } from '../lock';
import { useStore } from '../store';
import { space } from '../theme';

const APP_VERSION: string = require('../../app.json').expo.version;

type Note = { area: 'lock' | 'key' | 'import' | 'export' | 'data'; text: string; bad?: boolean } | null;

export function SettingsScreen() {
  const { profile, setProfile, apiKey, setApiKey, importData, exportJson, loadSample, clearAll, applications, storageError } = useStore();
  const { user, aiReady, aiUsage } = useAccount();
  const [ownKey, setOwnKey] = useState(false);
  const lock = useLock();
  const [key, setKey] = useState('');
  const [json, setJson] = useState('');
  const [note, setNote] = useState<Note>(null);

  const show = (area: NonNullable<Note>['area']) =>
    note?.area !== area ? null : note.bad ? (
      <ErrorText>{note.text}</ErrorText>
    ) : (
      <Text style={s.ok} accessibilityLiveRegion="polite">
        {note.text}
      </Text>
    );

  const saveKey = async (value: string) => {
    if (value && !keyKind(value)) {
      setNote({ area: 'key', text: 'This is not a Groq or Claude key. It should start with gsk_ or sk-ant-.', bad: true });
      return;
    }
    try {
      await setApiKey(value);
      setKey('');
      setNote({ area: 'key', text: value ? 'Key saved' : 'Key removed' });
    } catch (e) {
      setNote({ area: 'key', text: `Could not change the key: ${errorText(e)}`, bad: true });
    }
  };
  const toggleLock = async () => {
    const on = !lock.enabled;
    try {
      const result = await lock.setEnabled(on);
      if (result === 'ok') setNote({ area: 'lock', text: on ? 'App lock is on' : 'App lock is off' });
      else if (result === 'no-screen-lock') setNote({ area: 'lock', text: "Set a fingerprint or PIN in your phone's settings first, then try again.", bad: true });
      else setNote({ area: 'lock', text: 'Not changed, because the check did not pass.', bad: true });
    } catch (e) {
      setNote({ area: 'lock', text: `Could not change the lock: ${errorText(e)}`, bad: true });
    }
  };
  const runImport = () => {
    try {
      const { added, skipped } = importData(parseBackup(json));
      setJson('');
      setNote({ area: 'import', text: `${plural(added, 'job')} added, ${skipped} skipped because ${skipped === 1 ? 'it was' : 'they were'} already in your list.` });
    } catch (e) {
      setNote({ area: 'import', text: errorText(e), bad: true });
    }
  };
  const runExport = async () => {
    try {
      await Clipboard.setStringAsync(exportJson());
      setNote({ area: 'export', text: 'Backup copied. Paste it somewhere safe.' });
    } catch (e) {
      setNote({ area: 'export', text: `Could not copy: ${errorText(e)}`, bad: true });
    }
  };
  const sample = () => {
    loadSample();
    setNote({ area: 'data', text: 'Sample data loaded' });
  };

  return (
    <ScrollScreen>
      <View style={s.card}>
        <Field label="Your name" hint="Used to sign follow-up drafts" testID="settings-name" value={profile.name} maxLength={120} onChangeText={(name) => setProfile({ ...profile, name })} autoCapitalize="words" />
      </View>

      <AccountCard />

      {LOCK_SUPPORTED ? (
        <Section title="App lock">
          <View style={s.card}>
          <Text style={s.small}>
            {lock.enabled ? 'On. ' : 'Off. '}
            When it is on, HuntMate asks for your fingerprint or phone PIN when you open it, and after 30 seconds away. Your phone does the check. HuntMate never sees your fingerprint.
          </Text>
          <Button label={lock.enabled ? 'Turn off app lock' : 'Turn on app lock'} testID="toggle-lock" onPress={toggleLock} />
          {show('lock')}
          </View>
        </Section>
      ) : null}

      <Section title="AI assistant">
        <View style={s.card}>
          {apiKey ? (
            <>
              <Text style={s.strong}>{keyKind(apiKey) === 'groq' ? 'Your own Groq key is in use' : 'Your own Claude key is in use'}</Text>
              <Text style={s.small}>Your questions, name, skills, web searches and the job records it looks up go to this service.</Text>
              <Button label="Remove key" onPress={() => saveKey('')} />
            </>
          ) : (
            <>
              {aiReady && user ? (
                <View>
                  <Text style={s.strong}>Included with your account</Text>
                  <Text style={s.small} testID="ai-left">
                    {aiUsage ? `${aiUsage.left} of ${aiUsage.limit || 10} free questions left today. ` : 'Free questions every day. '}
                    Your questions, name, skills, web searches and the job records it looks up go through HuntMate's server to Groq, the AI company that answers. HuntMate does not keep them.
                  </Text>
                </View>
              ) : (
                <Text style={s.small}>
                  {aiReady
                    ? 'The AI is free and needs no key. Sign in with Google above to start.'
                    : 'Turn on a real AI that can answer anything and search the web. It needs a free key from Groq. No card is needed.'}
                </Text>
              )}
              {aiReady && !ownKey ? (
                <Button label="Use my own key instead" kind="plain" testID="own-key" onPress={() => setOwnKey(true)} />
              ) : (
                <>
                  <Button label="Get a free key" icon="open-outline" onPress={() => void Linking.openURL('https://console.groq.com/keys')} />
                  <Field label="Paste your key" hint={`Starts with gsk_. A Claude key (sk-ant-) also works and is billed to you. ${Platform.OS === 'web' ? 'The key is kept until you refresh this page.' : 'It is kept in this phone\'s secure storage.'}`} testID="api-key-input" value={key} onChangeText={setKey} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" />
                  <Button label="Save key" kind="primary" disabled={!key.trim()} onPress={() => saveKey(key.trim())} />
                </>
              )}
            </>
          )}
          {note?.area === 'key' && note.text === 'Key saved' ? null : show('key')}
        </View>
      </Section>

      <Section title="Import a backup">
        <View style={s.card}>
        <Field
          label="Backup text"
          hint="Paste a backup you copied before. Jobs already in your list are left as they are."
          testID="import-input"
          placeholder="Paste the backup JSON here"
          value={json}
          onChangeText={setJson}
          multiline
          style={{ height: 120 }}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Button label="Import" accessibilityLabel="Import backup" testID="import-button" disabled={!json.trim()} onPress={runImport} />
        {show('import')}
        </View>
      </Section>

      <Section title="Export a backup">
        <View style={s.card}>
        <Text style={s.small}>Copies your jobs, name and skills as JSON. Your API key is never included.</Text>
        <Button label="Copy backup" onPress={runExport} />
        {show('export')}
        </View>
      </Section>

      {/* Signed in, a cleared list would sync as deleted jobs, so sign out or delete the account instead. */}
      {!user || storageError ? (
      <Section title="Data on this device">
        <View style={s.card}>
          {user ? null : applications.length || profile.skills.length || profile.name ? (
            <ConfirmButton
              label="Load sample data"
              question={`This replaces your ${plural(applications.length, 'job')}, name and skills with samples. It cannot be undone.`}
              confirmLabel="Replace my data"
              onConfirm={sample}
            />
          ) : (
            <Button label="Load sample data" onPress={sample} />
          )}
          <ConfirmButton
            label="Clear all data"
            question={user ? 'This clears the damaged copy on this device. Your account copy then loads again.' : `Delete ${plural(applications.length, 'job')}, your name and your skills? This cannot be undone.${apiKey ? ' Your API key stays until you remove it.' : ''}`}
            confirmLabel="Delete everything"
            onConfirm={() => {
              clearAll();
              setNote({ area: 'data', text: 'All data cleared' });
            }}
          />
          {show('data')}
        </View>
      </Section>
      ) : null}
      <Text style={[s.small, { textAlign: 'center', marginTop: space.xl }]}>HuntMate {APP_VERSION}</Text>
    </ScrollScreen>
  );
}
