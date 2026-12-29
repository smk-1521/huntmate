import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { keyKind } from '../agent/providers/pick';
import { errorText, plural } from '../components/format';
import { Button, ConfirmButton, ErrorText, Field, ScrollScreen, Section, s } from '../components/ui';
import { parseBackup } from '../data/backup';
import { LOCK_SUPPORTED } from '../data/lockStorage';
import { useLock } from '../lock';
import { useStore } from '../store';
import { space } from '../theme';

type Note = { area: 'lock' | 'key' | 'import' | 'export' | 'data'; text: string; bad?: boolean } | null;

export function SettingsScreen() {
  const { profile, setProfile, apiKey, setApiKey, importData, exportJson, loadSample, clearAll, applications } = useStore();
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
      <Field label="Your name" hint="Used to sign follow-up drafts" testID="settings-name" value={profile.name} maxLength={120} onChangeText={(name) => setProfile({ ...profile, name })} autoCapitalize="words" />

      {LOCK_SUPPORTED ? (
        <Section title="App lock">
          <Text style={s.small}>
            {lock.enabled ? 'On. ' : 'Off. '}
            When it is on, HuntMate asks for your fingerprint or phone PIN when you open it, and after 30 seconds away. Your phone does the check. HuntMate never sees your fingerprint.
          </Text>
          <Button label={lock.enabled ? 'Turn off app lock' : 'Turn on app lock'} testID="toggle-lock" onPress={toggleLock} />
          {show('lock')}
        </Section>
      ) : null}

      <Section title="AI for the agent">
        <Text style={s.small}>
          Optional. Without a key the agent runs in basic mode. Add a free Groq key (starts with gsk_), or a Claude key that is billed to your own account (starts with sk-ant-).{' '}
          {Platform.OS === 'web' ? 'The key is kept until you refresh this page.' : "The key is stored in this device's secure store."} Your questions, name, skills and the job records it looks up go to that service.
        </Text>
        {apiKey ? (
          <>
            <Text style={s.strong}>{keyKind(apiKey) === 'groq' ? 'Groq key saved' : 'Claude key saved'}</Text>
            <Button label="Remove key" onPress={() => saveKey('')} />
          </>
        ) : (
          <>
            <Field label="API key" testID="api-key-input" value={key} onChangeText={setKey} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" />
            <Button label="Save key" disabled={!key.trim()} onPress={() => saveKey(key.trim())} />
          </>
        )}
        {note?.area === 'key' && note.text === 'Key saved' ? null : show('key')}
      </Section>

      <Section title="Import a backup">
        <Field
          label="Backup text"
          hint="Jobs already in your list are left as they are"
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
      </Section>

      <Section title="Export a backup">
        <Text style={s.small}>Copies your jobs, name and skills as JSON. Your API key is never included.</Text>
        <Button label="Copy backup" onPress={runExport} />
        {show('export')}
      </Section>

      <Section title="Data on this device">
        <View style={{ gap: space.m }}>
          {applications.length || profile.skills.length || profile.name ? (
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
            question={`Delete ${plural(applications.length, 'job')}, your name and your skills? This cannot be undone.${apiKey ? ' Your API key stays until you remove it.' : ''}`}
            confirmLabel="Delete everything"
            onConfirm={() => {
              clearAll();
              setNote({ area: 'data', text: 'All data cleared' });
            }}
          />
          {show('data')}
        </View>
      </Section>
    </ScrollScreen>
  );
}
