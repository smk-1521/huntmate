import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import { errorText, plural, showDate } from '../components/format';
import { Avatar } from '../components/JobRow';
import { Button, Chip, ConfirmButton, ErrorText, ScrollScreen, Section, s, StageBadge } from '../components/ui';
import { followUpStatus, isOpen, silentDays } from '../domain/followups';
import { changeStage, logFollowUp, removeApplication } from '../domain/operations';
import { STAGE_LABEL, STAGES } from '../domain/types';
import { useStore } from '../store';
import { color, font, radius, space } from '../theme';
import type { RootParams } from './nav';

export function JobDetailScreen({ route, navigation }: NativeStackScreenProps<RootParams, 'JobDetail'>) {
  const { applications, setApplications, today } = useStore();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const app = applications.find((a) => a.id === route.params.id);

  if (!app) {
    return (
      <ScrollScreen>
        <Text style={s.body}>This job is no longer in your list.</Text>
        <View style={{ marginTop: space.l }}>
          <Button label="Go back" onPress={() => navigation.goBack()} />
        </View>
      </ScrollScreen>
    );
  }

  const status = followUpStatus(app, today);
  const days = isOpen(app) ? silentDays(app, today) : null;
  const headline =
    status.kind === 'due' ? 'Follow-up due'
    : status.kind === 'waiting' ? `Follow-up due in ${plural(status.dueIn, 'day')}`
    : status.kind === 'exhausted' ? 'Followed up twice, no reply'
    : status.kind === 'no_date' ? 'Date missing. Edit this job to add one.'
    : 'No follow-up needed at this stage';
  const facts: [string, string][] = [
    ['Applied on', app.appliedOn ? showDate(app.appliedOn) : 'Not known'],
    ['Last contact', app.lastContactOn ? showDate(app.lastContactOn) : 'None recorded'],
    ['Follow-ups sent', String(app.followUpsSent)],
    ['Location', app.location || 'Not added'],
    ['Source', app.source || 'Not added'],
  ];
  const draftText = app.draft ? `Subject: ${app.draft.subject}\n\n${app.draft.body}` : '';

  const attempt = async (job: () => void | Promise<void>) => {
    setError('');
    setMessage('');
    try {
      await job();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const copy = async () => {
    await Clipboard.setStringAsync(draftText);
    setMessage('Copied');
  };
  const share = async () => {
    if (Platform.OS === 'web') return copy();
    await Share.share({ message: draftText, title: app.draft?.subject });
  };

  return (
    <ScrollScreen>
      <View style={{ flexDirection: 'row', gap: space.l, alignItems: 'center' }}>
        <Avatar app={app} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[s.h1, { fontSize: 26, lineHeight: 31 }]} accessibilityRole="header">
            {app.company}
          </Text>
          <Text style={s.body}>{app.role}</Text>
          <StageBadge stage={app.stage} />
        </View>
      </View>

      <View style={[d.status, status.kind === 'due' && { backgroundColor: color.due }]}>
        {days !== null ? (
          <View>
            <Text style={d.number}>{days}</Text>
            <Text style={d.unit}>{days === 1 ? 'day quiet' : 'days quiet'}</Text>
          </View>
        ) : null}
        <Text style={[s.strong, { flex: 1, fontSize: 18, lineHeight: 25 }]}>{headline}</Text>
      </View>

      {isOpen(app) ? (
        <View style={{ gap: space.s, marginTop: space.l }}>
          <Button
            label="I sent the follow-up"
            kind="primary"
            onPress={() =>
              attempt(() => {
                setApplications((apps) => logFollowUp(apps, app.id, today));
                setMessage('Follow-up recorded. Counting again from today.');
              })
            }
          />
          <Text style={s.small}>This resets the quiet days to 0{app.draft ? ' and removes the saved draft' : ''}.</Text>
        </View>
      ) : null}
      {message ? (
        <Text style={[s.ok, { marginTop: space.s }]} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
      <ErrorText>{error}</ErrorText>

      {app.draft ? (
        <Section title="Saved draft">
          <View style={s.card}>
            <Text style={s.strong} selectable>
              {app.draft.subject}
            </Text>
            <Text style={s.body} selectable>
              {app.draft.body}
            </Text>
            <Text style={s.small}>Written {showDate(app.draft.createdOn)}</Text>
            <View style={s.wrap}>
              <Button icon="copy-outline" label={message === 'Copied' ? 'Copied' : 'Copy'} accessibilityLabel="Copy draft" onPress={() => attempt(copy)} />
              <Button icon="share-outline" label="Share" accessibilityLabel="Share draft" onPress={() => attempt(share)} />
            </View>
          </View>
        </Section>
      ) : isOpen(app) ? (
        <Section title="Follow-up message">
          <Button
            icon="sparkles-outline"
            label="Write it with AI"
            onPress={() => navigation.popTo('Tabs', { screen: 'Agent', params: { prompt: `Draft a follow-up to ${app.company} – ${app.role}` } })}
          />
        </Section>
      ) : null}

      <Section title="Stage">
        <Text style={s.small}>Changing the stage counts as contact today and starts the follow-ups again.</Text>
        <View style={s.wrap}>
          {STAGES.map((st) => (
            <Chip
              key={st}
              label={STAGE_LABEL[st]}
              accessibilityLabel={`Set stage to ${STAGE_LABEL[st]}`}
              selected={app.stage === st}
              onPress={() => attempt(() => setApplications((apps) => changeStage(apps, app.id, st, today)))}
            />
          ))}
        </View>
      </Section>

      <Section title="Details">
        <View style={s.surface}>
          {facts.map(([k, v], i) => (
            <View key={k} style={[d.fact, i > 0 && s.divider]}>
              <Text style={[s.small, { width: 116 }]}>{k}</Text>
              <Text style={[s.body, { flex: 1 }]}>{v}</Text>
            </View>
          ))}
        </View>
      </Section>

      <Section title="Notes">
        <View style={s.card}>
          <Text style={app.notes ? s.body : s.small} selectable>
            {app.notes || 'No notes yet.'}
          </Text>
        </View>
      </Section>

      <View style={{ marginTop: space.xl, gap: space.m }}>
        <Button icon="create-outline" label="Edit" accessibilityLabel="Edit job" onPress={() => navigation.navigate('JobForm', { id: app.id })} />
        <ConfirmButton
          label="Delete"
          question={`Delete ${app.company}? This cannot be undone.`}
          confirmLabel="Delete job"
          onConfirm={() => {
            setApplications((apps) => removeApplication(apps, app.id));
            navigation.goBack();
          }}
        />
      </View>
    </ScrollScreen>
  );
}

const d = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: space.xl, marginTop: space.xl, paddingHorizontal: space.xl, paddingVertical: space.l, borderRadius: radius.xl, backgroundColor: color.surface },
  number: { fontFamily: font.display, fontSize: 56, lineHeight: 60, letterSpacing: -1, color: color.ink, fontVariant: ['tabular-nums'] },
  unit: { fontFamily: font.medium, fontSize: 14, lineHeight: 18, color: color.ink },
  fact: { flexDirection: 'row', gap: space.m, paddingHorizontal: space.l, paddingVertical: 14 },
});
