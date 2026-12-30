import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../account';
import { lastQuestion } from '../agent/loop';
import { FILE_TOOL } from '../agent/tools';
import type { Decision, Message, ToolResult } from '../agent/types';
import { useAgent } from '../agent/useAgent';
import { Logo } from '../components/Bars';
import { errorText, plural } from '../components/format';
import { Markdown } from '../components/Markdown';
import { Button, ErrorText, IconButton, s, StorageBanner, type IconName } from '../components/ui';
import { saveFile, savePdf } from '../data/saveFile';
import { isDocument, toPrintable, toWord } from '../domain/document';
import { checkFiles, toDownload, type NewFile } from '../domain/files';
import { dueFollowUps } from '../domain/followups';
import { isWebUrl, toPlainText } from '../domain/markdown';
import { useStore } from '../store';
import { color, radius, space, TOUCH } from '../theme';
import type { TabParams } from './nav';

const DONE: Record<string, string> = {
  search_web: 'Searched the web',
  create_files: 'Made a file',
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
  included: 'AI on: questions go to Groq through HuntMate',
  groq: 'AI on: this chat is sent to Groq',
  claude: 'AI on: this chat is sent to Anthropic',
} as const;
const WRITES = ['add_application', 'save_followup_draft', 'change_stage', 'log_followup'];

function toolLine(r: ToolResult): string {
  if (!r.isError) return DONE[r.name] ?? 'Used a tool';
  if (r.output.startsWith('The user declined')) return 'You declined a change';
  return WRITES.includes(r.name) ? 'A change could not be made. Nothing was saved for it.' : 'A lookup did not work';
}

type Source = { title: string; url: string };

/** Links from the web searches made since the last question. */
function sourcesBefore(messages: Message[], index: number): Source[] {
  const found: Source[] = [];
  for (let i = index - 1; i >= 0 && messages[i].role !== 'user'; i--) {
    const m = messages[i];
    if (m.role !== 'tool') continue;
    for (const r of m.results) {
      if (r.name !== 'search_web' || r.isError) continue;
      try {
        for (const src of (JSON.parse(r.output) as { sources: Source[] }).sources) if (isWebUrl(src.url) && !found.some((f) => f.url === src.url)) found.push(src);
      } catch {
        // No links to show.
      }
    }
  }
  return found;
}

function SmallAction({ icon, text, label, onPress, testID }: { icon: IconName; text: string; label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [a.action, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={16} color={color.muted} />
      <Text style={s.small}>{text}</Text>
    </Pressable>
  );
}

function CopyAction({ text, label, testID }: { text: string; label: string; testID?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return <SmallAction testID={testID} icon={copied ? 'checkmark' : 'copy-outline'} text={copied ? 'Copied' : 'Copy'} label={label} onPress={() => void Clipboard.setStringAsync(text).then(() => setCopied(true), () => undefined)} />;
}

type MadeFile = { title: string; files: NewFile[] };

/** Finds the content the AI wrote for a file it just made. */
function madeFile(messages: Message[], index: number, callId: string): MadeFile | null {
  const before = messages[index - 1];
  const input = before?.role === 'assistant' ? before.toolCalls.find((c) => c.id === callId)?.input : null;
  const made = input as MadeFile | null | undefined;
  try {
    return made ? { title: made.title, files: checkFiles(made.files) } : null;
  } catch {
    return null;
  }
}

function FileCard({ file }: { file: MadeFile }) {
  const [problem, setProblem] = useState('');
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const download = useMemo(() => toDownload(file.title, file.files), [file]);
  const zip = file.files.length > 1;
  const save = async (work: () => Promise<void>) => {
    setProblem('');
    setHint('');
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setProblem(`Could not save the file: ${errorText(e)}`);
    } finally {
      setBusy(false);
    }
  };
  const pdf = () => {
    if (Platform.OS === 'web') setTimeout(() => setHint('In the print window, choose "Save as PDF".'));
    return savePdf(toPrintable(file.files[0]));
  };
  return (
    <View style={[s.surface, { padding: space.l, gap: space.m }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <Ionicons name={zip ? 'folder-open-outline' : 'document-text-outline'} size={28} color={color.ink} />
        <View style={{ flex: 1 }}>
          <Text style={s.strong} numberOfLines={2}>
            {download.name}
          </Text>
          <Text style={s.small}>{zip ? `${plural(file.files.length, 'file')} inside` : download.name.endsWith('.html') ? 'Opens in any browser' : 'Text file'}</Text>
        </View>
      </View>
      <Button label={Platform.OS === 'web' ? 'Download' : 'Save or share'} icon="download-outline" kind="primary" testID="download-file" accessibilityLabel={`Download ${download.name}`} disabled={busy} onPress={() => void save(() => saveFile(download))} />
      {isDocument(file.files) ? (
        <View style={{ flexDirection: 'row', gap: space.m }}>
          <View style={{ flex: 1 }}>
            <Button label="PDF" icon="document-outline" testID="download-pdf" accessibilityLabel="Save as PDF" disabled={busy} onPress={() => void save(pdf)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Word" icon="document-text-outline" testID="download-word" accessibilityLabel="Download as Word" disabled={busy} onPress={() => void save(async () => saveFile(toWord(file.files[0])))} />
          </View>
        </View>
      ) : null}
      {hint ? <Text style={s.small}>{hint}</Text> : null}
      <ErrorText>{problem}</ErrorText>
    </View>
  );
}

function Answer({ text, sources, onRetry }: { text: string; sources: Source[]; onRetry?: () => void }) {
  return (
    <View style={{ gap: space.m }}>
      <Markdown text={text} />
      {sources.length ? (
        <View style={s.surface}>
          {sources.map((src, i) => (
            <Pressable key={src.url} accessibilityRole="link" accessibilityLabel={`Open source: ${src.title}`} onPress={() => void Linking.openURL(src.url).catch(() => undefined)} style={({ pressed }) => [a.source, i > 0 && s.divider, pressed && { backgroundColor: color.mist }]}>
              <Ionicons name="globe-outline" size={17} color={color.muted} />
              <Text style={[s.small, { flex: 1, color: color.ink }]} numberOfLines={1}>
                {src.title}
              </Text>
              <Ionicons name="open-outline" size={16} color={color.muted} />
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.l }}>
        <CopyAction text={toPlainText(text)} label="Copy answer" testID="copy-answer" />
        {onRetry ? <SmallAction icon="refresh" text="Try again" label="Answer this question again" onPress={onRetry} testID="retry" /> : null}
      </View>
    </View>
  );
}

function Bubble({ message, sources, onRetry, fileFor }: { message: Message; sources: Source[]; onRetry?: () => void; fileFor: (callId: string) => MadeFile | null }) {
  if (message.role === 'user')
    return (
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[s.body, a.user]} selectable>
          {message.text}
        </Text>
        <CopyAction text={message.text} label="Copy your message" testID="copy-question" />
      </View>
    );
  if (message.role === 'assistant') return message.text ? <Answer text={message.text} sources={sources} onRetry={onRetry} /> : null;
  return (
    <View style={{ gap: space.xs }}>
      {message.results.map((r) => (
        <View key={r.callId} style={a.step}>
          <Ionicons name={r.isError ? 'alert-circle-outline' : r.name === 'search_web' ? 'globe-outline' : 'checkmark-circle-outline'} size={16} color={color.muted} />
          <Text style={[s.small, { flexShrink: 1 }]}>{toolLine(r)}</Text>
        </View>
      ))}
      {message.results.map((r) => {
        const file = r.name === FILE_TOOL && !r.isError ? fileFor(r.callId) : null;
        return file ? <FileCard key={`file-${r.callId}`} file={file} /> : null;
      })}
    </View>
  );
}

export function AgentScreen({ route, navigation }: BottomTabScreenProps<TabParams, 'Agent'>) {
  const nav = useNavigation();
  const insets = useSafeAreaInsets();
  const { applications, today } = useStore();
  const { state, busy, service, ask, resolve, reset, canRetry, retry } = useAgent();
  const { user, aiReady, aiUsage, googleReady, signIn, busy: signingIn } = useAccount();
  // The included AI only needs a login, so offer that instead of a key.
  const offerLogin = !service && !user && !!aiReady && !!googleReady;
  const web = service === 'groq' || service === 'included';
  const [input, setInput] = useState('');
  const [sending, setSending] = useState('');
  const [retrying, setRetrying] = useState(false);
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

  const tryAgain = async () => {
    setRetrying(true);
    await retry();
    setRetrying(false);
  };
  // While a new answer is on its way, the old one is hidden but not lost.
  const shown = retrying ? state.messages.slice(0, lastQuestion(state.messages) + 1) : state.messages;

  const choose = (callId: string, decision: Decision) => {
    if (busy) return;
    const next = { ...choices, [callId]: decision };
    setChoices(next);
    if (state.pending.every((p) => next[p.callId])) void resolve(next).finally(() => setChoices({}));
  };

  const firstDue = dueFollowUps(applications, today)[0]?.app.company;
  const starters: { icon: IconName; text: string }[] = [
    { icon: 'today-outline', text: 'What should I do today?' },
    ...(firstDue ? [{ icon: 'create-outline' as const, text: `Draft a follow-up to ${firstDue}` }] : []),
    ...(web
      ? [
          { icon: 'globe-outline' as const, text: 'What do full stack developers with 2 to 3 years earn in Chennai now?' },
          { icon: 'school-outline' as const, text: 'Ask me one interview question and check my answer' },
        ]
      : [
          { icon: 'hourglass-outline' as const, text: "Who hasn't replied in 7 days?" },
          { icon: 'stats-chart-outline' as const, text: 'How is my search going?' },
        ]),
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
        <View style={[a.dot, { backgroundColor: service ? '#2E9E6B' : '#9AAAA4' }]} />
        <Text style={[s.small, { flex: 1 }]} testID="agent-note">
          {service === 'included' && aiUsage && !empty ? (aiUsage.left ? `${plural(aiUsage.left, 'AI question')} left today` : 'No AI questions left today') : SERVICE_NOTE[service ?? 'none']}
        </Text>
        {service ? <IconButton icon="options-outline" label="Change AI in Settings" onPress={() => nav.navigate('Settings')} /> : offerLogin ? null : <Button label="Turn on AI" kind="plain" accessibilityLabel="Turn on AI in Settings" onPress={() => nav.navigate('Settings')} />}
        {empty ? null : (
          <IconButton
            icon="add-circle-outline"
            label="New chat"
            disabled={busy}
            onPress={() => {
              reset();
              setChoices({});
            }}
          />
        )}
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
            <Logo size={44} />
            <Text style={[s.h1, { marginTop: space.s }]} accessibilityRole="header">
              {service ? 'Ask me anything' : 'Ask about your job search'}
            </Text>
            <Text style={[s.body, { color: color.muted }]}>
              {web
                ? 'I know your job list and I can search the web. Nothing in your list changes until you approve it.'
                : service
                  ? 'I know your job list. Nothing in it changes until you approve it.'
                  : offerLogin
                    ? 'Sign in and the AI is ready: ask anything, search the web and draft follow-ups. It is free, and you need no key.'
                    : 'Basic mode answers a few questions about your list. Turn on the free AI to ask anything and search the web.'}
            </Text>
            {offerLogin ? <Button label="Continue with Google" icon="logo-google" kind="primary" testID="agent-google" disabled={signingIn} onPress={() => void signIn()} /> : null}
            {service === 'included' && aiUsage ? <Text style={s.small}>{aiUsage.left ? `You have ${plural(aiUsage.left, 'free question')} left today.` : 'Your free questions for today are used up. They come back at midnight, India time.'}</Text> : null}
            {applications.length === 0 ? <Text style={s.strong}>Your job list is empty here, so answers will be general. Add a job, or import a backup in Settings.</Text> : null}
            <View style={[s.surface, { marginTop: space.s }]}>
              {starters.map((q, i) => (
                <Pressable key={q.text} accessibilityRole="button" onPress={() => send(q.text)} style={({ pressed }) => [a.starter, i > 0 && s.divider, pressed && { backgroundColor: color.mist }]}>
                  <Ionicons name={q.icon} size={20} color={color.ink} />
                  <Text style={[s.body, { flex: 1 }]}>{q.text}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        {shown.map((m, i) => (
          <Bubble
            key={i}
            message={m}
            fileFor={(callId) => madeFile(state.messages, i, callId)}
            sources={m.role === 'assistant' ? sourcesBefore(state.messages, i) : []}
            onRetry={canRetry && state.status === 'idle' && i === shown.length - 1 ? tryAgain : undefined}
          />
        ))}
        {busy && sending ? <Text style={[s.body, a.user]}>{sending}</Text> : null}
        {waiting
          ? state.pending.map((p, i) => {
              const choice = choices[p.callId];
              return (
                <View key={p.callId} style={a.card}>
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
          <View style={a.step} accessibilityLiveRegion="polite">
            <ActivityIndicator size="small" color={color.muted} />
            <Text style={s.small}>Thinking</Text>
          </View>
        ) : null}
        {state.status === 'error' && !busy ? (
          <View style={{ gap: space.m, alignItems: 'flex-start' }}>
            <ErrorText>{state.error ?? 'Something went wrong.'}</ErrorText>
            {canRetry ? <Button label="Try again" icon="refresh" testID="retry" onPress={tryAgain} /> : null}
          </View>
        ) : null}
      </ScrollView>
      <View style={a.composer}>
        <View style={[a.box, locked && { backgroundColor: color.bg }]}>
          <TextInput
            testID="agent-input"
            accessibilityLabel="Message to the agent"
            style={[s.body, a.input]}
            placeholder={waiting ? 'Approve or decline first' : service ? 'Ask anything' : 'Ask about your jobs'}
            placeholderTextColor={color.muted}
            value={input}
            onChangeText={setInput}
            editable={!locked}
            multiline
            {...(Platform.OS === 'web' ? { rows: 1 } : {})}
            submitBehavior="submit"
            returnKeyType="send"
            onSubmitEditing={() => send(input)}
          />
          <Pressable
            testID="agent-send"
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: locked || !input.trim() }}
            disabled={locked || !input.trim()}
            onPress={() => send(input)}
            style={({ pressed }) => [a.send, (locked || !input.trim()) && { backgroundColor: '#B9C6C1' }, pressed && s.pressed]}
          >
            <Ionicons name="arrow-up" size={22} color={color.surface} />
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const a = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: TOUCH, paddingLeft: space.l, paddingRight: space.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  user: { alignSelf: 'flex-end', maxWidth: '86%', backgroundColor: color.ink, color: color.onDark, borderRadius: radius.l, borderBottomRightRadius: 6, paddingHorizontal: space.l, paddingVertical: 10, overflow: 'hidden' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36, paddingHorizontal: 2 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  source: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 44, paddingHorizontal: space.m },
  starter: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 58, paddingHorizontal: space.l, paddingVertical: space.m },
  card: { padding: space.l, gap: space.m, borderRadius: radius.l, borderWidth: 2, borderColor: color.due, backgroundColor: color.surface },
  composer: { paddingHorizontal: space.m, paddingTop: space.s, paddingBottom: space.m },
  box: { flexDirection: 'row', alignItems: 'flex-end', backgroundColor: color.surface, borderRadius: 28, borderWidth: 1.5, borderColor: color.line, paddingLeft: space.l, paddingRight: 5, paddingVertical: 4 },
  input: { flex: 1, minWidth: 0, minHeight: 44, maxHeight: 132, paddingVertical: 10, paddingRight: space.s },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: color.ink },
});
