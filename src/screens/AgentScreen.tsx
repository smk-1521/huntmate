import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Decision, Message, ToolResult } from '../agent/types';
import { useAgent } from '../agent/useAgent';
import { Button, ErrorText, s, StorageBanner } from '../components/ui';
import { dueFollowUps } from '../domain/followups';
import { useStore } from '../store';
import { color, radius, space, TOUCH } from '../theme';
import type { TabParams } from './nav';

const DONE: Record<string, string> = {
  list_applications: 'Checked your job list',
  get_due_followups: 'Checked which follow-ups are due',
  get_stats: 'Counted your applications',
  add_application: 'Added a job',
  save_followup_draft: 'Saved the draft',
  change_stage: 'Changed the stage',
  log_followup: 'Recorded the follow-up',
};
const SERVICE_NOTE = {
  none: 'Basic mode: fixed rules, works offline',
  groq: 'AI on: this chat is sent to Groq',
  claude: 'AI on: this chat is sent to Anthropic',
} as const;
const WRITES = ['add_application', 'save_followup_draft', 'change_stage', 'log_followup'];

function toolLine(r: ToolResult): string {
  if (!r.isError) return DONE[r.name] ?? 'Used a tool';
  if (r.output.startsWith('The user declined')) return 'You declined a change';
  return WRITES.includes(r.name) ? 'A change could not be made. Nothing was saved for it.' : 'A lookup did not work';
}

function Bubble({ message }: { message: Message }) {
  if (message.role === 'user') return <Text style={[s.body, a.user]}>{message.text}</Text>;
  if (message.role === 'assistant') {
    return message.text ? (
      <Text style={s.body} selectable>
        {message.text}
      </Text>
    ) : null;
  }
  return (
    <View>
      {message.results.map((r) => (
        <Text key={r.callId} style={s.small}>
          {toolLine(r)}
        </Text>
      ))}
    </View>
  );
}

export function AgentScreen({ route, navigation }: BottomTabScreenProps<TabParams, 'Agent'>) {
  const nav = useNavigation();
  const insets = useSafeAreaInsets();
  const { applications, today } = useStore();
  const { state, busy, service, ask, resolve, reset } = useAgent();
  const [input, setInput] = useState('');
  const [sending, setSending] = useState('');
  const [choices, setChoices] = useState<Record<string, Decision>>({});
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const waiting = state.status === 'awaiting_approval';
  const locked = busy || waiting;
  const empty = state.messages.length === 0 && !busy;
  const prompt = route.params?.prompt;

  // "Ask the agent for a draft" on a job fills the box; the person still presses Send.
  useEffect(() => {
    if (!prompt) return;
    setInput(prompt);
    navigation.setParams({ prompt: undefined });
  }, [prompt, navigation]);

  const send = async (text: string) => {
    if (locked || !text.trim()) return;
    setInput('');
    setSending(text.trim());
    await ask(text);
    setSending('');
  };

  const choose = (callId: string, decision: Decision) => {
    if (busy) return;
    const next = { ...choices, [callId]: decision };
    setChoices(next);
    if (state.pending.every((p) => next[p.callId])) void resolve(next).finally(() => setChoices({}));
  };

  const firstDue = dueFollowUps(applications, today)[0]?.app.company;
  const starters = [
    'What should I do today?',
    'Who needs a follow-up?',
    "Who hasn't replied in 7 days?",
    ...(firstDue ? [`Draft a follow-up to ${firstDue}`] : []),
    'How is my search going?',
  ];

  return (
    <KeyboardAvoidingView
      style={s.screen}
      behavior="padding"
      enabled={Platform.OS !== 'web'}
      keyboardVerticalOffset={insets.top + (Platform.OS === 'ios' ? 44 : 64)}
    >
      <StorageBanner />
      <View style={a.top}>
        <Text style={[s.small, { flex: 1 }]}>
          {SERVICE_NOTE[service ?? 'none']}
        </Text>
        <Button label={!service ? 'Add free AI' : 'Change'} kind="plain" accessibilityLabel="Change agent mode in Settings" onPress={() => nav.navigate('Settings')} />
        <Button
          label="New chat"
          kind="plain"
          disabled={busy || empty}
          onPress={() => {
            reset();
            setChoices({});
          }}
        />
      </View>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.l, gap: space.l }}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => {
          if (!empty) scroll.current?.scrollToEnd({ animated: true });
        }}
      >
        {empty ? (
          <View style={{ gap: space.m }}>
            <Text style={s.h2} accessibilityRole="header">
              Ask about your job search
            </Text>
            <Text style={s.body}>The agent can look things up and suggest changes. Nothing changes until you approve it.</Text>
            {applications.length === 0 ? <Text style={s.strong}>Your job list is empty here, so answers will be general. Add a job, or import a backup in Settings.</Text> : null}
            {starters.map((q) => (
              <Button key={q} label={q} onPress={() => send(q)} />
            ))}
          </View>
        ) : null}
        {state.messages.map((m, i) => (
          <Bubble key={i} message={m} />
        ))}
        {busy && sending ? <Text style={[s.body, a.user]}>{sending}</Text> : null}
        {waiting
          ? state.pending.map((p, i) => {
              const choice = choices[p.callId];
              return (
                <View key={p.callId} style={[s.surface, a.card]}>
                  <Text style={s.strong}>{p.title}</Text>
                  <Text style={s.body} selectable>
                    {p.detail}
                  </Text>
                  <View style={s.wrap}>
                    <Button
                      label={choice === 'approve' ? 'Approved' : 'Approve'}
                      accessibilityLabel={`Approve: ${p.title}`}
                      testID={`approve-${i}`}
                      kind={choice === 'decline' ? 'secondary' : 'primary'}
                      disabled={busy}
                      onPress={() => choose(p.callId, 'approve')}
                    />
                    <Button
                      label={choice === 'decline' ? 'Declined' : 'Decline'}
                      accessibilityLabel={`Decline: ${p.title}`}
                      testID={`decline-${i}`}
                      selected={choice === 'decline'}
                      disabled={busy}
                      onPress={() => choose(p.callId, 'decline')}
                    />
                  </View>
                </View>
              );
            })
          : null}
        {waiting && !busy && state.pending.length > 1 ? <Text style={s.small}>Choose for every card. Changes are made after the last choice.</Text> : null}
        {busy ? (
          <Text style={s.small} accessibilityLiveRegion="polite">
            Working on it
          </Text>
        ) : null}
        {state.status === 'error' && !busy ? <ErrorText>{state.error ?? 'Something went wrong. Try again.'}</ErrorText> : null}
      </ScrollView>
      <View style={a.composer}>
        <TextInput
          testID="agent-input"
          accessibilityLabel="Message to the agent"
          style={[s.input, a.input, locked && { backgroundColor: color.bg }]}
          placeholder={waiting ? 'Approve or decline first' : 'Ask about your jobs'}
          placeholderTextColor={color.muted}
          value={input}
          onChangeText={setInput}
          editable={!locked}
          multiline
          submitBehavior="submit"
          returnKeyType="send"
          onSubmitEditing={() => send(input)}
        />
        <Button label="Send" kind="primary" testID="agent-send" disabled={locked || !input.trim()} onPress={() => send(input)} />
      </View>
    </KeyboardAvoidingView>
  );
}

const a = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.l, borderBottomWidth: 1, borderBottomColor: color.line },
  user: { alignSelf: 'flex-end', maxWidth: '88%', backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: radius.m, paddingHorizontal: space.m, paddingVertical: space.s },
  card: { padding: space.l, gap: space.m, borderColor: color.ink },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.s, padding: space.m, backgroundColor: color.surface, borderTopWidth: 1, borderTopColor: color.line },
  input: { flex: 1, minWidth: 0, minHeight: TOUCH, maxHeight: 120 },
});
